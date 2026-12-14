// Tone.js 재생기와 오디오 렌더러.
// - 악기 세트(스튜디오·MusyngKite·FluidR3·FatBoy·가벼운 소리)를 골라 필요한 샘플만 받는다
// - 같은 오디오 그래프를 실시간 재생과 오프라인 렌더(WAV·MP3 저장)에 함께 쓴다
// - 마스터 이퀄라이저와 스펙트럼 분석기
// 모든 샘플은 무료 라이선스: 살라만더 피아노(CC BY 3.0), FluidR3(CC BY 3.0),
// MusyngKite·FatBoy(CC BY-SA 3.0), VCSL 타악기(CC0). 나머지는 합성음.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  const PIANO_BASE = 'https://tonejs.github.io/audio/salamander/';
  const GM_BASE = 'https://gleitz.github.io/midi-js-soundfonts/';
  const VCSL_BASE = 'https://cdn.jsdelivr.net/gh/sgossner/VCSL@master/';
  const LAME_URL = 'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js';
  const PIANO_NOTES = ['A1', 'C2', 'D#2', 'F#2', 'A2', 'C3', 'D#3', 'F#3', 'A3', 'C4', 'D#4', 'F#4', 'A4', 'C5', 'D#5', 'F#5', 'A5', 'C6', 'D#6', 'F#6', 'A6', 'C7'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  const SOUND_SETS = {
    studio: { name: '스튜디오', blurb: '살라만더 그랜드 + MusyngKite + 실제 심벌', gm: 'MusyngKite', piano: 'salamander', drums: 'vcsl', size: '처음 약 8MB' },
    detail: { name: 'MusyngKite 정밀', blurb: '피아노·기타·베이스 등 반음마다 개별 샘플', gm: 'MusyngKite', dense: true, piano: 'gm', drums: 'vcsl', size: '대용량' },
    musyng: { name: 'MusyngKite', blurb: '풍성하고 선명한 GM 음색', gm: 'MusyngKite', piano: 'gm', drums: 'vcsl', size: '처음 약 7MB' },
    fluid: { name: 'FluidR3', blurb: '맑고 가벼운 GM 음색', gm: 'FluidR3_GM', piano: 'gm', drums: 'vcsl', size: '처음 약 7MB' },
    fatboy: { name: 'FatBoy', blurb: '따뜻하고 빈티지한 GM 음색', gm: 'FatBoy', piano: 'gm', drums: 'vcsl', size: '처음 약 7MB' },
    light: { name: '가벼운 소리', blurb: '피아노만 샘플, 나머지는 합성음', gm: null, piano: 'salamander', drums: 'light', size: '처음 약 2MB' },
  };

  const CREDITS = [
    { what: 'Salamander Grand Piano V3', who: 'Alexander Holm', license: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' },
    { what: 'FluidR3 GM 사운드폰트', who: 'Frank Wen (midi-js-soundfonts 변환)', license: 'CC BY 3.0', url: 'https://github.com/gleitz/midi-js-soundfonts' },
    { what: 'Musyng Kite 사운드폰트', who: 'midi-js-soundfonts 변환', license: 'CC BY-SA 3.0', url: 'https://github.com/gleitz/midi-js-soundfonts' },
    { what: 'FatBoy 사운드폰트', who: 'fatboy.site (midi-js-soundfonts 변환)', license: 'CC BY-SA 3.0', url: 'https://github.com/gleitz/midi-js-soundfonts' },
    { what: 'VCSL 타악기 (심벌·하이햇·스네어)', who: 'Versilian Studios', license: 'CC0 1.0', url: 'https://github.com/sgossner/VCSL' },
    { what: 'Basic Pitch (오디오 → MIDI)', who: 'Spotify', license: 'Apache 2.0', url: 'https://github.com/spotify/basic-pitch-ts' },
    { what: 'Tone.js, @tonejs/midi', who: 'Yotam Mann 외', license: 'MIT', url: 'https://github.com/Tonejs/Tone.js' },
    { what: 'lamejs (MP3 인코더)', who: 'zhuker', license: 'LGPL 3.0', url: 'https://github.com/zhuker/lamejs' },
  ];

  // 스타일이 요구하는 소리 → GM 악기 이름과 샘플을 받을 음역 (3반음마다 한 개)
  const GM_NAMES = { piano: 'acoustic_grand_piano', rhodes: 'electric_piano_1', clav: 'clavinet', nylon: 'acoustic_guitar_nylon', steel: 'acoustic_guitar_steel', clean: 'electric_guitar_clean', upright: 'acoustic_bass', electric: 'electric_bass_finger' };
  const GM_RANGE = { piano: [33, 96], rhodes: [36, 93], clav: [36, 84], nylon: [40, 79], steel: [40, 79], clean: [40, 79], upright: [28, 55], electric: [28, 55] };
  const SOUND_LABEL = { piano: '피아노', rhodes: '로즈', clav: '클라비넷', nylon: '나일론 기타', steel: '스틸 기타', clean: '일렉 기타', upright: '업라이트 베이스', electric: '일렉 베이스' };
  const VCSL_KIT = {
    ride: 'Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_hit_stick_mp1.wav',
    crash: 'Idiophones/Struck Idiophones/Suspended Cymbal 2/susCymb2_hit_stick_mf1.wav',
    hat: 'Idiophones/Struck Idiophones/Hi-Hat Cymbal/HiHat_HitC_v2_rr1_Mid.wav',
    ohat: 'Idiophones/Struck Idiophones/Hi-Hat Cymbal/HiHat_HitLoose_rr1_Mid.wav',
    snare: 'Membranophones/Struck Membranophones/Snare Drum, Modern 2/Snare3M_HitSN_v4_rr1_Mid.wav',
    rim: 'Membranophones/Struck Membranophones/Snare Drum, Modern 2/Snare3M_Xstick_v2_rr1_Mid.wav',
  };
  const KIT_FOR = { vcsl: Object.keys(VCSL_KIT), light: ['hat', 'snare', 'rim'] };

  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

  function gmKey(set, snd) {
    return (set.dense ? 'dense:' : '') + set.gm + '/' + GM_NAMES[snd];
  }

  function gmUrls([lo, hi], step) {
    const urls = {};
    for (let m = lo; m <= hi; m += step) {
      const n = FLAT[m % 12] + (Math.floor(m / 12) - 1);
      urls[n] = n + '.mp3';
    }
    return urls;
  }

  // ---------- 오디오 그래프 ----------
  // 지금 Tone 컨텍스트(실시간 또는 오프라인)에 노드를 만든다. 악기는 처음 쓸 때 만든다.

  // 악기별 [음량 dB, 리버브 보내기]. 파트별 실제 출력을 재서 멜로디 기준으로 맞춘 값
  // (멜로디 -17 dB 안팎, 컴핑 4~6 dB 아래, 베이스 3~5 dB 아래, 드럼은 스타일 따라)
  // lh = 피아노 솔로의 왼손 (오른손보다 6 dB 낮게)
  const GM_LEVEL = {
    acoustic_grand_piano: { lead: [0, 0.32], comp: [4, 0.28], lh: [-6, 0.3] },
    electric_piano_1: { lead: [8, 0.25], comp: [4, 0.22] },
    clavinet: { lead: [2, 0.08], comp: [2, 0.08] },
    acoustic_guitar_nylon: { lead: [-3, 0.22], comp: [-7, 0.22] },
    acoustic_guitar_steel: { comp: [-7, 0.16] },
    electric_guitar_clean: { comp: [-5, 0.12] },
    acoustic_bass: { bass: [6, 0.05] },
    electric_bass_finger: { bass: [0, 0.03] },
  };

  function levelFor(role, src) {
    if (src === 'salamander') return { lead: [8, 0.32], comp: [-2, 0.28], lh: [2, 0.3] }[role] || [-2, 0.28];
    if (src.startsWith('vcsl/')) return { ride: [-3, 0.2], crash: [-12, 0.3], hat: [-10, 0.1], ohat: [-17, 0.1], snare: [-8, 0.12], rim: [-4, 0.1] }[src.slice(5)];
    if (src.includes('/')) {
      const lv = GM_LEVEL[src.split('/')[1]] || {};
      return lv[role] || lv.comp || lv.bass || [0, 0.2];
    }
    if (role === 'lh') return src === 'synth-piano' ? [-14, 0.3] : [2, 0.3];
    return {
      'fm-rhodes': role === 'lead' ? [0, 0.25] : [-4, 0.22],
      'synth-piano': role === 'lead' ? [-10, 0.3] : [-18, 0.3],
      'synth-clav': [0, 0.08],
      'synth-upright': [-13, 0.06],
      'synth-electric': [-17, 0.03],
      'synth-sub': [-15, 0.02],
      'metal-ride': [-34, 0.2],
      'metal-crash': [-33, 0.3],
      'metal-ohat': [-34, 0.1],
      'metal-hat': [-36, 0.05],
      'membrane-kick': [-8, 0.04],
      'noise-snare': [-20, 0.12],
      'noise-brush': [-24, 0.25],
      'noise-pop': [-24, 0],
      'click-rim': [-18, 0.08],
    }[src] || [-12, 0.1];
  }

  function makeSynth(src) {
    switch (src) {
      case 'fm-rhodes': {
        const ep = new Tone.PolySynth(Tone.FMSynth, {
          harmonicity: 1, modulationIndex: 3.2,
          oscillator: { type: 'sine' },
          envelope: { attack: 0.003, decay: 2.4, sustain: 0.18, release: 0.9 },
          modulation: { type: 'sine' },
          modulationEnvelope: { attack: 0.002, decay: 0.5, sustain: 0.12, release: 0.6 },
        });
        ep.maxPolyphony = 24;
        return { inst: ep, out: ep.connect(new Tone.AutoPanner({ frequency: 3.2, depth: 0.35 }).start()) };
      }
      case 'synth-piano':
        return { inst: new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'fmtriangle', modulationType: 'sine', harmonicity: 2, modulationIndex: 1.2 },
          envelope: { attack: 0.005, decay: 1.2, sustain: 0.15, release: 0.9 },
        }) };
      case 'synth-clav': {
        const c = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'pulse', width: 0.3 }, envelope: { attack: 0.002, decay: 0.22, sustain: 0.06, release: 0.05 } });
        return { inst: c, out: c.connect(new Tone.Filter({ type: 'bandpass', frequency: 1400, Q: 0.8 })) };
      }
      case 'synth-upright':
        return { inst: new Tone.MonoSynth({
          oscillator: { type: 'triangle' }, filter: { type: 'lowpass', Q: 1.5, rolloff: -24 },
          envelope: { attack: 0.004, decay: 0.5, sustain: 0.28, release: 0.16 },
          filterEnvelope: { attack: 0.002, decay: 0.2, sustain: 0.18, release: 0.2, baseFrequency: 90, octaves: 3.4, exponent: 2 },
        }) };
      case 'synth-electric':
        return { inst: new Tone.MonoSynth({
          oscillator: { type: 'square' }, filter: { type: 'lowpass', Q: 1, rolloff: -24 },
          envelope: { attack: 0.004, decay: 0.35, sustain: 0.55, release: 0.08 },
          filterEnvelope: { attack: 0.003, decay: 0.25, sustain: 0.3, release: 0.1, baseFrequency: 150, octaves: 2.4 },
        }) };
      case 'synth-sub':
        return { inst: new Tone.MonoSynth({ oscillator: { type: 'sine' }, envelope: { attack: 0.01, decay: 0.3, sustain: 0.85, release: 0.25 }, filterEnvelope: { baseFrequency: 800, octaves: 0 } }) };
      case 'metal-ride':
        return { inst: new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 1.1, release: 0.5 }, harmonicity: 5.1, modulationIndex: 36, resonance: 5400, octaves: 1.2 }) };
      case 'metal-crash':
        return { inst: new Tone.MetalSynth({ envelope: { attack: 0.002, decay: 2.6, release: 1.4 }, harmonicity: 4.7, modulationIndex: 48, resonance: 3800, octaves: 1.8 }) };
      case 'metal-ohat':
        return { inst: new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 0.32, release: 0.1 }, harmonicity: 5.1, modulationIndex: 32, resonance: 7000, octaves: 1 }) };
      case 'metal-hat':
        return { inst: new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 0.06, release: 0.02 }, harmonicity: 5.1, modulationIndex: 32, resonance: 8000, octaves: 1 }) };
      case 'membrane-kick':
        return { inst: new Tone.MembraneSynth({ pitchDecay: 0.045, octaves: 5, envelope: { attack: 0.001, decay: 0.38, sustain: 0, release: 0.1 } }) };
      case 'noise-snare': {
        const s = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.16, sustain: 0 } });
        return { inst: s, out: s.connect(new Tone.Filter({ type: 'highpass', frequency: 900 })) };
      }
      case 'noise-brush': {
        const b = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.06, decay: 0.25, sustain: 0.35, release: 0.2 } });
        return { inst: b, out: b.connect(new Tone.Filter({ type: 'bandpass', frequency: 2600, Q: 0.6 })) };
      }
      case 'noise-pop': {
        const p = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.0005, decay: 0.006, sustain: 0, release: 0.004 } });
        return { inst: p, out: p.connect(new Tone.Filter({ type: 'highpass', frequency: 1200 })) };
      }
      case 'click-rim':
        return { inst: new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 } }) };
    }
    return null;
  }

  const defaultMix = () => Object.fromEntries(['melody', 'comp', 'bass', 'drums'].map(part => [
    part, { db: 0, pan: 0, reverb: 100, solo: false, on: true },
  ]));

  function buildGraph(player, live) {
    const g = { insts: {}, lastStart: {} };
    const limiter = new Tone.Limiter(-1).toDestination();
    g.eq = JZ.EQ_DEFAULT_BANDS.map((b) => new Tone.BiquadFilter({ type: b.type, frequency: b.freq, Q: b.q, gain: 0 }));
    for (let i = 0; i < g.eq.length - 1; i++) g.eq[i].connect(g.eq[i + 1]);
    g.eq[g.eq.length - 1].connect(limiter);
    g.tone = new Tone.Filter({ type: 'lowpass', frequency: 20000, rolloff: -12 }).connect(g.eq[0]);
    g.glue = new Tone.Compressor({ threshold: -18, ratio: 2.5, attack: 0.02, release: 0.25 }).connect(g.tone);
    const verb = new Tone.Reverb({ decay: 2.6, preDelay: 0.02, wet: 1 }).connect(g.glue);
    g.ready = verb.ready;
    const buses = [];
    function setBus(bus, ramp) {
      const v = player.mix[bus.part];
      if (!v) return;
      const set = (param, value) => {
        if (ramp) param.rampTo(value, 0.03);
        else param.value = value;
      };
      set(bus.level.volume, player.muted[bus.part] ? -100 : bus.db + v.db);
      set(bus.pan.pan, v.pan / 100);
      set(bus.wet.gain, bus.send * v.reverb / 100);
    }
    g.updateMix = () => buses.forEach(b => setBus(b, true));
    g.bus = (db, send, part) => {
      const level = new Tone.Volume(db).connect(g.glue);
      if (!part) return level;
      const wet = new Tone.Gain(send).connect(verb);
      level.connect(wet);
      const pan = new Tone.Panner(0).connect(level);
      const bus = { level, wet, pan, db, send, part };
      buses.push(bus);
      setBus(bus, false);
      return pan;
    };
    if (live) {
      g.fft = new Tone.FFT({ size: 4096, smoothing: 0.78, normalRange: false });
      limiter.connect(g.fft);
    }
    g.crackle = new Tone.Noise('pink');
    g.crackle.connect(new Tone.Filter({ type: 'bandpass', frequency: 3500, Q: 0.5 }).connect(g.bus(-44, 0, 'drums')));

    // role:src 열쇠로 악기를 한 번만 만든다
    g.inst = (role, src) => {
      const key = role + ':' + src;
      if (g.insts[key]) return g.insts[key];
      const [db, send] = levelFor(role === 'original' ? 'lead' : role, src);
      const part = { lead: 'melody', comp: 'comp', lh: 'comp', bass: 'bass', drum: 'drums' }[role];
      const out = g.bus(db, send, part);
      let inst;
      const map = player.bankMaps[src];
      if (map) {
        const release = role === 'bass' ? 0.12 : src.startsWith('vcsl/') ? 0.4 : role === 'lead' || role === 'lh' || role === 'original' ? 1.1 : 0.8;
        inst = new Tone.Sampler({ urls: map, release }).connect(out);
      } else {
        const made = makeSynth(src);
        inst = made.inst;
        (made.out || made.inst).connect(out);
      }
      g.insts[key] = inst;
      return inst;
    };

    // 소리 이름 → 지금 쓸 수 있는 소스 (샘플이 없으면 합성음)
    g.srcFor = (snd, set) => {
      if (snd === 'piano' || snd === 'original') {
        const k = set.piano === 'gm' && set.gm ? gmKey(set, 'piano') : 'salamander';
        if (player.bankMaps[k]) return k;
        return player.bankMaps.salamander ? 'salamander' : 'synth-piano';
      }
      if (snd === 'sub') return 'synth-sub';
      const bank = set.gm && GM_NAMES[snd] ? gmKey(set, snd) : null;
      if (bank && player.bankMaps[bank]) return bank;
      const fallback = { steel: 'synth-clav', clean: 'synth-clav', rhodes: 'fm-rhodes', clav: 'synth-clav', upright: 'synth-upright', electric: 'synth-electric' }[snd];
      return fallback || (player.bankMaps.salamander ? 'salamander' : 'synth-piano');
    };

    // 음표 → [역할, 소스]. 재생 전에 악기를 미리 만들 때(g.prime)도 같은 규칙을 쓴다
    g.resolve = (n, ctx) => {
      const { sound, set, piano } = ctx;
      switch (n.part) {
        case 'melody': return ['lead', g.srcFor(sound.lead, set)];
        case 'original': return ['original', g.srcFor('original', set)];
        // 피아노 솔로는 같은 피아노 소리로, 왼손은 반주답게 조금 작게
        case 'comp': return piano ? ['lh', g.srcFor('piano', set)] : ['comp', g.srcFor(sound.comp, set)];
        case 'bass': return piano ? ['lh', g.srcFor('piano', set)] : ['bass', g.srcFor(sound.bass, set)];
        default: return ['drum', g.drumSrc(n.drum)];
      }
    };

    g.drumSrc = (d) => {
      if (d === 'brush') return 'noise-brush';
      if (d === 'pop') return 'noise-pop';
      if (d === 'kick') return 'membrane-kick';
      if (player.bankMaps['vcsl/' + d]) return 'vcsl/' + d;
      return { ride: 'metal-ride', crash: 'metal-crash', ohat: 'metal-ohat', hat: 'metal-hat', snare: 'noise-snare', rim: 'click-rim' }[d] || 'noise-snare';
    };

    // 오프라인 렌더에서는 렌더 도중에 노드를 만들 수 없어서 쓸 악기를 미리 만든다
    g.prime = (notes, ctx) => {
      for (const n of notes) g.inst(...g.resolve(n, ctx));
    };

    // 한 목소리 악기(모노 신스·잡음)는 같은 시각에 두 번 시작할 수 없어서 겹치면 몇 ms 미룬다
    const MONO = new Set(['noise-brush', 'noise-pop', 'noise-snare', 'membrane-kick', 'click-rim', 'synth-upright', 'synth-electric', 'synth-sub']);

    g.trigger = (n, time, dur, ctx) => {
      const [role, src] = g.resolve(n, ctx);
      const inst = g.inst(role, src);
      const v = n.vel;
      if (MONO.has(src)) {
        // Tone은 지난 시각을 현재 시각으로 당겨 붙이므로, 같은 방식으로 맞춘 뒤 비교한다
        const key = role + ':' + src;
        const last = g.lastStart[key] ?? -1;
        time = Math.max(time, inst.context.currentTime);
        if (time <= last) time = last + 0.003;
        g.lastStart[key] = time;
      }
      if (role !== 'drum') return inst.triggerAttackRelease(Tone.Frequency(n.pitch, 'midi').toFrequency(), dur, time, v);
      // 긴 심벌 꼬리는 적당히 줄인다
      if (src.startsWith('vcsl/')) return inst.triggerAttackRelease('C2', { ride: 1.4, crash: 3, ohat: 0.6 }[n.drum] || 0.5, time, v);
      switch (src) {
        case 'noise-brush': return inst.triggerAttackRelease(dur, time, v);
        case 'noise-pop': return inst.triggerAttackRelease(0.01, time, v);
        case 'noise-snare': return inst.triggerAttackRelease(0.15, time, v);
        case 'membrane-kick': return inst.triggerAttackRelease('D1', 0.3, time, v);
        case 'metal-ride': return inst.triggerAttackRelease(330, 0.08, time, v);
        case 'metal-crash': return inst.triggerAttackRelease(280, 1.2, time, v);
        case 'metal-ohat': return inst.triggerAttackRelease(620, 0.2, time, v);
        case 'metal-hat': return inst.triggerAttackRelease(700, 0.05, time, v);
        case 'click-rim': return inst.triggerAttackRelease('E6', 0.03, time, v);
      }
    };

    g.applyEQ = (eq, ramp) => {
      const num = (x, d) => (Number.isFinite(x) ? x : d);
      g.eq.forEach((f, i) => {
        const def = JZ.EQ_DEFAULT_BANDS[i];
        const raw = eq.bands[i] || def;
        // 저장된 값이 깨져 있어도 필터에 NaN이 들어가지 않게
        const b = { type: raw.type || def.type, freq: num(raw.freq, def.freq), gain: num(raw.gain, 0), q: num(raw.q, def.q) };
        f.type = b.type;
        const gain = eq.bypass ? 0 : b.gain;
        if (ramp) {
          f.frequency.rampTo(b.freq, 0.05);
          f.gain.rampTo(gain, 0.05);
          f.Q.rampTo(b.q, 0.05);
        } else {
          f.frequency.value = b.freq;
          f.gain.value = gain;
          f.Q.value = b.q;
        }
      });
    };
    g.applyFx = (fx) => {
      g.tone.frequency.value = (fx && fx.lowpass) || 20000;
    };
    return g;
  }

  // ---------- 재생기 ----------

  // 샘플 연주는 페달을 떼거나 같은 건반을 다시 누를 때까지 연장한다. MIDI에는 원래 길이와 CC64를 쓴다.
  function performedNotes(arr) {
    if (!arr.pedal?.length) return arr.notes;
    const next = new Map();
    let i = arr.pedal.length - 1;
    const notes = [...arr.notes];
    for (let k = notes.length - 1; k >= 0; k--) {
      const n = notes[k];
      while (i >= 0 && arr.pedal[i].beat > n.start) i--;
      if (i >= 0 && arr.pedal[i].value && arr.pedal[i + 1]) {
        const end = Math.min(arr.pedal[i + 1].beat, next.get(n.pitch) ?? Infinity);
        if (end > n.start + n.dur) notes[k] = { ...n, dur: end - n.start };
      }
      next.set(n.pitch, n.start);
    }
    return notes;
  }

  class Player {
    constructor() {
      this.mix = defaultMix();
      this.muted = {};
      this.playing = false;
      this.onEnd = null;
      this.fromBeat = 0;
      this.spb = 0.5;
      this.usingFallback = false;
      this.setKey = 'studio';
      this.eq = { bands: JZ.EQ_DEFAULT_BANDS.map((b) => ({ ...b })), bypass: false };
      this.bankMaps = {};
      this._banks = {};
      this._audio = null;
    }

    init(onStatus) {
      if (!this._init) this._init = this._build(onStatus || (() => {}));
      return this._init;
    }

    async _build(onStatus) {
      await Tone.start();
      onStatus('loading');
      this.g = buildGraph(this, true);
      this.g.applyEQ(this.eq);
      const map = await this._loadBank('salamander');
      this.usingFallback = !map;
      await this.g.ready;
      onStatus(this.usingFallback ? 'fallback' : 'ready');
    }

    // 샘플 묶음을 한 번만 받는다. 실패하면 null (그때는 합성음으로)
    _loadBank(key) {
      if (!this._banks[key]) {
        let baseUrl, urls;
        if (key === 'salamander') {
          baseUrl = PIANO_BASE;
          urls = {};
          for (const n of PIANO_NOTES) urls[n] = n.replace('#', 's') + '.mp3';
        } else if (key.startsWith('vcsl/')) {
          // Tone의 로더는 경로를 다시 인코딩해서 공백·@가 든 주소가 깨진다 → 직접 받아 디코딩
          const url = VCSL_BASE + encodeURI(VCSL_KIT[key.slice(5)]).replace(/,/g, '%2C');
          this._banks[key] = withTimeout(fetch(url)
            .then((r) => {
              if (!r.ok) throw new Error(r.status);
              return r.arrayBuffer();
            })
            .then((ab) => Tone.getContext().decodeAudioData(ab)), 40000)
            .then((buf) => {
              const map = { C2: new Tone.ToneAudioBuffer(buf) };
              this.bankMaps[key] = map;
              return map;
            })
            .catch(() => null);
          return this._banks[key].then(map => { if (!map) delete this._banks[key]; return map; });
        } else {
          const [set, name] = key.replace(/^dense:/, '').split('/');
          const snd = Object.keys(GM_NAMES).find((k) => GM_NAMES[k] === name);
          baseUrl = `${GM_BASE}${set}/${name}-mp3/`;
          urls = gmUrls(GM_RANGE[snd], key.startsWith('dense:') ? 1 : 3);
        }
        this._banks[key] = withTimeout(new Promise((resolve, reject) => {
          const b = new Tone.ToneAudioBuffers({ urls, baseUrl, onload: () => resolve(b), onerror: reject });
        }), 40000)
          .then((b) => {
            const map = {};
            for (const n of Object.keys(urls)) map[n] = b.get(n);
            this.bankMaps[key] = map;
            return map;
          })
          .catch(() => null);
      }
      const loading = this._banks[key];
      loading.then(map => { if (!map && this._banks[key] === loading) delete this._banks[key]; });
      return loading;
    }

    setSoundSet(key) {
      if (!SOUND_SETS[key]) return;
      this.setKey = key;
    }

    _ctx(arr) {
      return { sound: arr.sound || { lead: 'piano', comp: 'piano', bass: 'upright' }, set: SOUND_SETS[this.setKey], piano: !!arr.piano };
    }

    // 이 편곡을 지금 세트로 연주하는 데 필요한 샘플 묶음
    _needs(arr) {
      const set = SOUND_SETS[this.setKey];
      const sound = arr.sound || {};
      const parts = new Set(arr.notes.map((n) => n.part));
      const out = [];
      const add = (snd) => {
        if (!snd) return;
        if (snd === 'piano') {
          if (set.piano === 'gm' && set.gm) out.push([gmKey(set, 'piano'), SOUND_LABEL.piano]);
        } else if (set.gm && GM_NAMES[snd]) out.push([gmKey(set, snd), SOUND_LABEL[snd]]);
      };
      if (parts.has('melody')) add(sound.lead);
      if (arr.piano) add('piano');
      else {
        if (parts.has('comp')) add(sound.comp);
        if (parts.has('bass')) add(sound.bass);
      }
      if (parts.has('drums')) for (const d of KIT_FOR[set.drums] || []) out.push(['vcsl/' + d, '드럼']);
      const seen = new Set();
      return out.filter(([k]) => !this.bankMaps[k] && !seen.has(k) && seen.add(k));
    }

    async prepare(arr, onStatus = () => {}) {
      const needs = this._needs(arr);
      const set = SOUND_SETS[this.setKey];
      let done = 0;
      if (needs.length) onStatus(`${set.name} 소리를 불러오는 중입니다… (0/${needs.length})`);
      await Promise.all(needs.map(async ([key, label]) => {
        await this._loadBank(key);
        done++;
        onStatus(`${set.name} 소리를 불러오는 중입니다… (${label}, ${done}/${needs.length})`);
      }));
      return needs.filter(([k]) => !this.bankMaps[k]).map(([, label]) => label);
    }

    play(arr, fromBeat = 0, loopEnd = null) {
      this.stop();
      const T = Tone.Transport;
      const ctx = this._ctx(arr);
      this.g.applyFx(arr.fx);
      if (arr.fx && arr.fx.crackle) this.g.crackle.start();
      this.spb = 60 / arr.bpm;
      this.fromBeat = fromBeat;
      if (loopEnd != null) {
        T.setLoopPoints(0, (loopEnd - fromBeat) * this.spb);
        T.loop = true;
      }
      for (const n of performedNotes(arr)) {
        // 경계보다 살짝 앞당긴 타격음은 첫 박에 붙이고, 길게 끌던 음은 남은 만큼 복원한다.
        if (loopEnd != null && n.start >= loopEnd - 0.03) continue;
        const offset = n.start - fromBeat;
        const held = offset < -0.03;
        if (held && (n.part === 'drums' || n.dur + offset <= 0.01)) continue;
        const at = Math.max(0, offset) * this.spb;
        let dur = Math.max(0.04, (held ? n.dur + offset : n.dur) * this.spb);
        if (loopEnd != null) dur = Math.min(dur, (loopEnd - fromBeat) * this.spb - at);
        T.schedule((time) => {
          if (!this.muted[n.part]) this.g.trigger(n, time, dur, ctx);
        }, at);
      }
      if (loopEnd == null) T.schedule((time) => Tone.Draw.schedule(() => this._finished(), time), (arr.total - fromBeat) * this.spb + 1.5);
      T.start('+0.08');
      this.playing = true;
    }

    // 오디오 파일로 들어온 곡의 원본 소리
    playAudio(buffer) {
      this.stop();
      this.g.applyFx(null);
      const p = new Tone.Player(buffer).connect(this.g.bus(0, 0));
      p.onstop = () => {
        if (this._audio === p) this._finished();
      };
      this._audio = p;
      p.start('+0.05');
      this.spb = 1;
      this.fromBeat = 0;
      this.playing = true;
    }

    _finished() {
      this.stop();
      if (this.onEnd) this.onEnd();
    }

    stop() {
      if (typeof Tone === 'undefined') return;
      const T = Tone.Transport;
      T.stop();
      T.cancel(0);
      T.loop = false;
      this.playing = false;
      if (this._audio) {
        const a = this._audio;
        this._audio = null;
        a.stop();
        a.dispose();
      }
      if (!this.g) return;
      for (const inst of Object.values(this.g.insts)) {
        if (inst.releaseAll) inst.releaseAll();
        else if (inst instanceof Tone.MonoSynth) inst.triggerRelease();
      }
      if (this.g.crackle.state === 'started') this.g.crackle.stop();
    }

    position() {
      return this.fromBeat + Math.max(0, Tone.Transport.seconds) / this.spb;
    }

    setMix(mix, muted) {
      this.mix = mix;
      this.muted = muted;
      if (this.g) this.g.updateMix();
    }

    setEQ(eq) {
      this.eq = { bands: eq.bands.map((b) => ({ ...b })), bypass: !!eq.bypass };
      if (this.g) this.g.applyEQ(this.eq, true);
    }

    analyser() {
      return this.g ? this.g.fft : null;
    }

    // 오프라인 렌더 → AudioBuffer. onProgress(0..1)
    async render(arr, { muted = {}, onProgress = () => {}, onStatus = () => {} } = {}) {
      await this._loadBank('salamander');
      await this.prepare(arr, onStatus);
      const spb = 60 / arr.bpm;
      const duration = arr.total * spb + 3;
      const ctx = this._ctx(arr);
      const eq = this.eq;
      let estimate = null;
      const buffer = await Tone.Offline(async (off) => {
        const g = buildGraph(this, false);
        g.applyEQ(eq);
        g.applyFx(arr.fx);
        const notes = performedNotes(arr).filter((n) => !muted[n.part]);
        g.prime(notes, ctx);
        await g.ready;
        const T = off.transport;
        for (const n of notes) {
          const dur = Math.max(0.04, n.dur * spb);
          T.schedule((time) => g.trigger(n, time, dur, ctx), n.start * spb);
        }
        // 앞 절반: 음표를 시간순으로 배치(실제 진행), 뒤 절반: 실제 렌더링(진행을 알 수 없어 점점 다가가는 추정치)
        const step = Math.max(1, duration / 40);
        for (let t = step; t < duration; t += step) {
          T.schedule(() => {
            onProgress(0.5 * (t / duration));
            if (t + step >= duration && !estimate) {
              let p = 0.5;
              estimate = setInterval(() => onProgress((p += (0.97 - p) * 0.06)), 250);
            }
          }, t);
        }
        if (arr.fx && arr.fx.crackle && !muted.drums) g.crackle.start(0);
        T.start(0);
      }, duration, 2, 44100).finally(() => clearInterval(estimate));
      // 리미터를 넘는 순간 피크가 있으면 전체를 -1 dBFS로 낮춰 파일에서 잘리지 않게
      const out = buffer.get();
      let peak = 0;
      for (let c = 0; c < out.numberOfChannels; c++) {
        const d = out.getChannelData(c);
        for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
      }
      if (peak > 0.891) {
        const k = 0.891 / peak;
        for (let c = 0; c < out.numberOfChannels; c++) {
          const d = out.getChannelData(c);
          for (let i = 0; i < d.length; i++) d[i] *= k;
        }
      }
      onProgress(1);
      return out;
    }
  }

  // ---------- 파일로 만들기 ----------

  function encodeWav(buffer) {
    const ch = Math.min(2, buffer.numberOfChannels);
    const len = buffer.length;
    const data = new DataView(new ArrayBuffer(44 + len * ch * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF');
    data.setUint32(4, 36 + len * ch * 2, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    data.setUint32(16, 16, true);
    data.setUint16(20, 1, true);
    data.setUint16(22, ch, true);
    data.setUint32(24, buffer.sampleRate, true);
    data.setUint32(28, buffer.sampleRate * ch * 2, true);
    data.setUint16(32, ch * 2, true);
    data.setUint16(34, 16, true);
    str(36, 'data');
    data.setUint32(40, len * ch * 2, true);
    const chans = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
    let o = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < ch; c++) {
        const s = Math.max(-1, Math.min(1, chans[c][i]));
        data.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        o += 2;
      }
    }
    return new Blob([data.buffer], { type: 'audio/wav' });
  }

  let lameLoading = null;
  function loadLame() {
    if (window.lamejs) return Promise.resolve();
    if (!lameLoading) {
      lameLoading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = LAME_URL;
        s.onload = resolve;
        s.onerror = () => {
          lameLoading = null;
          reject(new Error('MP3 인코더를 받지 못했습니다. 인터넷 연결을 확인해 주세요.'));
        };
        document.head.appendChild(s);
      });
    }
    return lameLoading;
  }

  // 메인 스레드를 막지 않도록 조금씩 나눠 인코딩한다
  async function encodeMp3(buffer, kbps = 192, onProgress = () => {}) {
    await loadLame();
    const toInt16 = (f) => {
      const out = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) {
        const s = Math.max(-1, Math.min(1, f[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return out;
    };
    const left = toInt16(buffer.getChannelData(0));
    const right = toInt16(buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : buffer.getChannelData(0));
    const enc = new lamejs.Mp3Encoder(2, buffer.sampleRate, kbps);
    const chunks = [];
    const block = 1152 * 40;
    for (let i = 0; i < left.length; i += block) {
      const out = enc.encodeBuffer(left.subarray(i, i + block), right.subarray(i, i + block));
      if (out.length) chunks.push(new Uint8Array(out));
      if ((i / block) % 8 === 0) {
        onProgress(i / left.length);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const end = enc.flush();
    if (end.length) chunks.push(new Uint8Array(end));
    onProgress(1);
    return new Blob(chunks, { type: 'audio/mpeg' });
  }

  // 편곡 → MIDI 파일 (Uint8Array). 악기 번호는 스타일의 소리에 맞춘 GM 프로그램
  const GM_PROGRAM = { piano: 0, rhodes: 4, clav: 7, nylon: 24, steel: 25, clean: 27, upright: 32, electric: 33, sub: 38 };

  // @tonejs/midi 2.x는 문자열의 각 문자를 한 바이트로 기록한다.
  const midiText = (name) => Array.from(new TextEncoder().encode(name), b => String.fromCharCode(b)).join('');

  function exportMidi(arr, muted = {}) {
    const midi = new Midi();
    midi.header.setTempo(arr.bpm);
    midi.header.timeSignatures.push({ ticks: 0, timeSignature: [arr.meter, 4], measures: 0 });
    midi.header.name = midiText(arr.name);
    midi.header.update();
    const ppq = midi.header.ppq;
    const sound = arr.sound || { lead: 'piano', comp: 'piano', bass: 'upright' };
    const parts = arr.piano
      ? [['melody', 'Piano RH', 0, 0], ['comp', 'Piano LH', 0, 0]]
      : [
        ['melody', 'Melody', 0, GM_PROGRAM[sound.lead]],
        ['comp', 'Comping', 1, GM_PROGRAM[sound.comp]],
        ['bass', 'Bass', 2, GM_PROGRAM[sound.bass]],
        ['drums', 'Drums', 9, 0],
      ];
    let wrotePedal = false;
    for (const [part, name, channel, program] of parts) {
      if (muted[part]) continue;
      const notes = arr.notes.filter((n) => n.part === part && n.pitch > 0);
      if (!notes.length) continue;
      const tr = midi.addTrack();
      tr.name = name;
      tr.channel = channel;
      tr.instrument.number = program;
      if (arr.piano && !wrotePedal && arr.pedal?.length) {
        for (const p of arr.pedal) tr.addCC({ number: 64, value: p.value, ticks: Math.round(p.beat * ppq) });
        wrotePedal = true;
      }
      for (const n of notes) {
        tr.addNote({ midi: n.pitch, ticks: Math.round(n.start * ppq), durationTicks: Math.max(1, Math.round(n.dur * ppq)), velocity: n.vel });
      }
    }
    return midi.toArray();
  }

  // 원곡(오디오에서 바꾼 것, 작곡한 것, 불러온 MIDI)을 그대로 MIDI로
  function exportSongMidi(song, tracksInfo) {
    const midi = new Midi();
    midi.header.setTempo(song.bpm);
    midi.header.timeSignatures.push({ ticks: 0, timeSignature: [song.meter, 4], measures: 0 });
    midi.header.name = midiText(song.name);
    midi.header.update();
    const ppq = midi.header.ppq;
    const byTrack = new Map();
    for (const n of song.original) {
      if (!byTrack.has(n.track)) byTrack.set(n.track, []);
      byTrack.get(n.track).push(n);
    }
    [...byTrack.keys()].sort((a, b) => a - b).forEach((id, i) => {
      const info = (tracksInfo || [])[id] || {};
      const tr = midi.addTrack();
      tr.name = midiText(info.name || `Track ${i + 1}`);
      tr.channel = i >= 9 ? i + 1 : i;
      tr.instrument.number = info.program || 0;
      for (const n of byTrack.get(id)) {
        tr.addNote({ midi: n.pitch, ticks: Math.round(n.start * ppq), durationTicks: Math.max(1, Math.round(n.dur * ppq)), velocity: Math.min(1, n.vel || 0.7) });
      }
    });
    return midi.toArray();
  }

  Object.assign(JZ, { Player, performedNotes, defaultMix, SOUND_SETS, CREDITS, exportMidi, exportSongMidi, encodeWav, encodeMp3 });
})(typeof window !== 'undefined' ? window : globalThis);
