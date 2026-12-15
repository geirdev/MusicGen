// Tone.js 재생기와 오디오 렌더러.
// - 내장 스튜디오와 온라인 악기 세트에서 필요한 샘플만 받는다
// - 같은 오디오 그래프를 실시간 재생과 오프라인 렌더(WAV·MP3 저장)에 함께 쓴다
// - 마스터 이퀄라이저와 스펙트럼 분석기
// 내장 음원의 출처와 가공 방법은 vendor/studio/README.md에 기록한다.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  const PIANO_BASE = 'https://tonejs.github.io/audio/salamander/';
  const GM_BASE = 'https://gleitz.github.io/midi-js-soundfonts/';
  const VCSL_BASE = 'https://cdn.jsdelivr.net/gh/sgossner/VCSL@master/';
  const PIANO_NOTES = ['A1', 'C2', 'D#2', 'F#2', 'A2', 'C3', 'D#3', 'F#3', 'A3', 'C4', 'D#4', 'F#4', 'A4', 'C5', 'D#5', 'F#5', 'A5', 'C6', 'D#6', 'F#6', 'A6', 'C7'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  const SOUND_SETS = {
    studio: { name: '스튜디오 · C5 그랜드', blurb: '6단계 터치의 Yamaha C5, 더블베이스와 재즈 드럼', gm: 'MusyngKite', piano: 'c5', drums: 'kit', size: '트리오 내장' },
    gs: { name: 'GeneralUser GS', blurb: '원본 MIDI 기본값 · 128가지 악기와 13개 드럼 키트', size: '내장 31MB' },
    classic: { name: '기존 스튜디오', blurb: '살라만더 그랜드 + MusyngKite + 실제 심벌', gm: 'MusyngKite', piano: 'salamander', drums: 'vcsl', size: '처음 약 8MB' },
    detail: { name: 'MusyngKite 정밀', blurb: '피아노·기타·베이스 등 반음마다 개별 샘플', gm: 'MusyngKite', dense: true, piano: 'gm', drums: 'vcsl', size: '대용량' },
    musyng: { name: 'MusyngKite', blurb: '풍성하고 선명한 GM 음색', gm: 'MusyngKite', piano: 'gm', drums: 'vcsl', size: '처음 약 7MB' },
    fluid: { name: 'FluidR3', blurb: '맑고 가벼운 GM 음색', gm: 'FluidR3_GM', piano: 'gm', drums: 'vcsl', size: '처음 약 7MB' },
    fatboy: { name: 'FatBoy', blurb: '따뜻하고 빈티지한 GM 음색', gm: 'FatBoy', piano: 'gm', drums: 'vcsl', size: '처음 약 7MB' },
    light: { name: '가벼운 소리', blurb: '피아노만 샘플, 나머지는 합성음', gm: null, piano: 'salamander', drums: 'light', size: '처음 약 2MB' },
  };

  const CREDITS = [
    { what: 'GeneralUser GS 2.0.3', who: 'S. Christian Collins', license: 'GeneralUser GS License 2.0', url: 'vendor/gm/GeneralUser.LICENSE', source: 'https://www.schristiancollins.com/generaluser' },
    { what: 'SpessaSynth Core', who: 'Spessasus', license: 'Apache 2.0', url: 'https://github.com/spessasus/spessasynth_core' },
    { what: 'midi-file', who: 'Carter Thaxton', license: 'MIT', url: 'https://github.com/carter-thaxton/midi-file' },
    { what: 'Salamander Grand Piano V3', who: 'Alexander Holm · MusicGen용 음정·길이·레벨 조정, MP3 변환', license: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/', source: 'https://archive.org/details/SalamanderGrandPianoV3' },
    { what: 'Meatbass 더블베이스', who: 'Karoryfer Samples', license: 'CC0 1.0', url: 'https://github.com/sfzinstruments/karoryfer.meatbass' },
    { what: 'Virtuosity Drums', who: 'Versilian Studios · Karoryfer Samples · Austin McMahon', license: 'CC0 1.0', url: 'https://github.com/sfzinstruments/virtuosity_drums' },
    { what: 'FluidR3 GM 사운드폰트', who: 'Frank Wen (midi-js-soundfonts 변환)', license: 'CC BY 3.0', url: 'https://github.com/gleitz/midi-js-soundfonts' },
    { what: 'Musyng Kite 사운드폰트', who: 'midi-js-soundfonts 변환', license: 'CC BY-SA 3.0', url: 'https://github.com/gleitz/midi-js-soundfonts' },
    { what: 'FatBoy 사운드폰트', who: 'fatboy.site (midi-js-soundfonts 변환)', license: 'CC BY-SA 3.0', url: 'https://github.com/gleitz/midi-js-soundfonts' },
    { what: 'VCSL 타악기 (심벌·하이햇·스네어)', who: 'Versilian Studios', license: 'CC0 1.0', url: 'https://github.com/sgossner/VCSL' },
    { what: 'Basic Pitch (오디오 → MIDI)', who: 'Spotify', license: 'Apache 2.0', url: 'https://github.com/spotify/basic-pitch-ts' },
    { what: 'Tone.js, @tonejs/midi', who: 'Yotam Mann 외', license: 'MIT', url: 'https://github.com/Tonejs/Tone.js' },
    { what: 'lamejs (MP3 인코더)', who: 'zhuker', license: 'LGPL 3.0', url: 'https://github.com/zhuker/lamejs' },
  ];

  // 스타일이 요구하는 소리 → GM 악기 이름과 샘플을 받을 음역 (3반음마다 한 개)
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

  function withTimeout(promise, ms) {
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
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
    if (src === 'studio/c5') return { lead: [1.5, 0.23], comp: [-1.5, 0.16], lh: [0, 0.21] }[role] || [0, 0.14];
    if (src === 'studio/bass') return [-2, 0.07];
    if (src === 'studio/kit') return [-3, 0.08];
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
      // GS의 물리 채널을 현재 편성의 믹서에 연결한다. 피아노와 기본 밴드는 역할별로 묶는다.
      const ch = bus.part;
      const part = typeof ch !== 'number' ? ch : g.routes ? g.routes[ch]
        : ({ 0: 'melody', 1: 'comp', 2: 'bass', 9: 'drums' })[ch];
      const v = player.mix[part] || { db: 0, pan: 0, reverb: 100 };
      const level = g.routes && typeof ch === 'number' ? 6 : bus.db;
      const set = (param, value) => {
        if (ramp) param.rampTo(value, 0.03);
        else param.value = value;
      };
      set(bus.level.volume, player.muted[part] ? -100 : level + v.db);
      set(bus.pan.pan, v.pan / 100);
      set(bus.wet.gain, bus.send * v.reverb / 100);
    }
    g.updateMix = () => buses.forEach(b => setBus(b, true));
    const originalChannels = JZ.gm.sampleChannels(() => g.glue);
    const arrangedChannels = JZ.gm.sampleChannels(ch => g.bus(0, 0.14, 'ch' + ch));
    g.route = arr => {
      g.routes = arr.ensemble && Object.fromEntries(arr.tracks.map(t => [t.channel, JZ.mixKey(t)]));
      g.channels = arr.ensemble ? arrangedChannels : originalChannels;
      buses.forEach(b => setBus(b, false));
    };
    g.bus = (db, send, part) => {
      const level = new Tone.Volume(db).connect(g.glue);
      if (part == null) return level;
      const wet = new Tone.Gain(send).connect(verb);
      level.connect(wet);
      // Panner 기본값은 입력을 모노로 합치므로 스테레오 녹음의 두 채널을 유지한다.
      const pan = new Tone.Panner({ pan: 0, channelCount: 2 }).connect(level);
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

    // 가상악기를 교체해도 MIDI의 채널별 음량과 패닝을 독립적으로 처리한다.
    g.inst = (n, role, src) => {
      const channel = n.voice.controlled ? n.voice.channel : null;
      const key = role + ':' + src + (channel == null ? '' : ':' + channel) + (n.mix !== n.part ? ':' + n.mix : '');
      if (g.insts[key]) return g.insts[key];
      const [db, send] = levelFor(role === 'original' ? 'lead' : role, src);
      const part = n.mix === 'original' ? null : n.mix;
      // 기존 세트의 레벨은 중앙의 모노 패닝에서 빠지던 3 dB를 반영해 보정한다.
      const out = channel == null ? g.bus(db - (part && !src.startsWith('studio/') ? 3 : 0), send, part)
        : new Tone.Volume(db).connect(g.channels.get(channel).input);
      let inst;
      const map = player.bankMaps[src];
      if (src.startsWith('studio/')) {
        inst = JZ.studio.instrument(out, player.bankMaps, live);
      } else if (map) {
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

    g.resolve = n => {
      const { role, bank, alias, kit } = n.voice;
      if (n.sample && player.bankMaps[n.sample.key]) return [role, 'studio/' + n.sample.voice];
      if (bank && player.bankMaps[bank]) return [role, bank];
      if (kit) return ['drum', g.drumSrc(n.drum)];
      const fallback = { steel: 'synth-clav', clean: 'synth-clav', rhodes: 'fm-rhodes', clav: 'synth-clav',
        upright: 'synth-upright', electric: 'synth-electric', sub: 'synth-sub' }[alias];
      return [role, fallback || (player.bankMaps.salamander ? 'salamander' : 'synth-piano')];
    };

    g.drumSrc = (d) => {
      if (d === 'brush') return 'noise-brush';
      if (d === 'pop') return 'noise-pop';
      if (d === 'kick') return 'membrane-kick';
      if (player.bankMaps['vcsl/' + d]) return 'vcsl/' + d;
      return { ride: 'metal-ride', crash: 'metal-crash', ohat: 'metal-ohat', hat: 'metal-hat', snare: 'noise-snare', rim: 'click-rim' }[d] || 'noise-snare';
    };

    // 오프라인 렌더에서는 렌더 도중에 노드를 만들 수 없어서 쓸 악기를 미리 만든다
    g.prime = notes => {
      for (const n of notes) g.inst(n, ...g.resolve(n));
    };

    // 한 목소리 악기(모노 신스·잡음)는 같은 시각에 두 번 시작할 수 없어서 겹치면 몇 ms 미룬다
    const MONO = new Set(['noise-brush', 'noise-pop', 'noise-snare', 'membrane-kick', 'click-rim', 'synth-upright', 'synth-electric', 'synth-sub']);

    g.trigger = (n, time, dur, elapsed) => {
      if (n.voice.bank === 'gs') return g.gs.postMessage(JZ.gm.noteEvents(n, time, dur));
      const [role, src] = g.resolve(n);
      const inst = g.inst(n, role, src);
      if (src.startsWith('studio/')) return inst.trigger(n, time, dur, elapsed);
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

  // 긴 곡은 기본 오프라인 컨텍스트를 잠시 멈춰 다음 구간의 타건만 추가한다.
  // 한 그래프에서 이어서 렌더하므로 경계를 걸친 음과 리버브는 그대로 남는다.
  async function renderOffline(player, arr, notes, duration, muted, onProgress) {
    const original = Tone.getContext();
    const audio = new OfflineAudioContext(2, Math.ceil(duration * 44100), 44100);
    const off = new Tone.OfflineContext(audio);
    const spb = 60 / arr.bpm;
    try {
      Tone.setContext(off);
      const g = buildGraph(player, false);
      g.route(arr);
      g.applyEQ(player.eq);
      g.applyFx(arr.fx);
      const gm = notes.filter(n => n.voice.bank === 'gs');
      if (gm.length) {
        await withTimeout(JZ.gm.attach(g, player.bankMaps.gs, JZ.gm.offlineEvents(arr, gm)), 15000);
        notes = notes.filter(n => n.voice.bank !== 'gs');
      }
      g.prime(notes);
      for (const c of arr.controls || []) g.channels.control(c, c.time);
      await g.ready;
      const step = typeof audio.suspend === 'function' ? 5 : duration;
      const batches = Array.from({ length: Math.ceil(duration / step) }, () => []);
      for (const n of notes) {
        if (n.sample && player.bankMaps[n.sample.key]) {
          batches[Math.floor(n.start * spb / step)].push(n);
        } else {
          off.transport.schedule(time => g.trigger(n, time, Math.max(0.04, n.dur * spb)), n.start * spb);
        }
      }
      const schedule = batch => {
        for (const n of batch) g.trigger(n, n.start * spb, Math.max(0.04, n.dur * spb));
      };
      schedule(batches[0]);
      if (arr.fx?.crackle && !muted.drums) g.crackle.start(0);
      off.transport.start(0);
      const pending = batches.slice(1).map((batch, i) => {
        const t = (i + 1) * step;
        return audio.suspend(t).then(() => {
          schedule(batch);
          onProgress(t / duration);
          return audio.resume();
        });
      });
      const [buffer] = await Promise.all([off.render(), ...pending]);
      return buffer.get();
    } finally {
      Tone.setContext(original);
    }
  }

  class Player {
    constructor() {
      this.mix = defaultMix();
      this.muted = {};
      this.playing = false;
      this.onEnd = null;
      this.fromBeat = 0;
      this.spb = 0.5;
      this.setKey = 'studio';
      this.eq = { bands: JZ.EQ_DEFAULT_BANDS.map((b) => ({ ...b })), bypass: false };
      this.bankMaps = {};
      this._banks = {};
      this._audio = null;
    }

    init() {
      if (!this._init) this._init = this._build().catch(err => {
        this._init = null;
        throw err;
      });
      return this._init;
    }

    async _build() {
      await Tone.start();
      this.g = buildGraph(this, true);
      this.g.applyEQ(this.eq);
      await this.g.ready;
    }

    async _fetchBank(key) {
      if (key === 'gs') {
        const r = await fetch('vendor/gm/GeneralUser-GS.sf2');
        if (!r.ok) throw new Error(r.status);
        return r.arrayBuffer();
      }
      const local = key.startsWith('studio/');
      if (local || key.startsWith('vcsl/')) {
        const url = local ? 'vendor/' + key + '.mp3'
          : VCSL_BASE + encodeURI(VCSL_KIT[key.slice(5)]).replace(/,/g, '%2C');
        const r = await fetch(url);
        if (!r.ok) throw new Error(r.status);
        const buf = await Tone.getContext().decodeAudioData(await r.arrayBuffer());
        return local ? buf : { C2: new Tone.ToneAudioBuffer(buf) };
      }
      let baseUrl, urls;
      if (key === 'salamander') {
        baseUrl = PIANO_BASE;
        urls = {};
        for (const n of PIANO_NOTES) urls[n] = n.replace('#', 's') + '.mp3';
      } else {
        const [set, name] = key.replace(/^dense:/, '').split('/');
        const snd = Object.keys(JZ.GM_PROGRAM).find(k => JZ.GM_FILES[JZ.GM_PROGRAM[k]] === name);
        baseUrl = `${GM_BASE}${set}/${name}-mp3/`;
        urls = gmUrls(GM_RANGE[snd] || [33, 96], key.startsWith('dense:') ? 1 : 3);
      }
      const buffers = await new Promise((resolve, reject) => {
        const b = new Tone.ToneAudioBuffers({ urls, baseUrl, onload: () => resolve(b), onerror: reject });
      });
      return Object.fromEntries(Object.keys(urls).map(n => [n, buffers.get(n)]));
    }

    // 진행 중인 요청을 공유한다. 실패한 음원만 다음 재생에서 다시 시도한다.
    _loadBank(key) {
      if (this.bankMaps[key]) return this.bankMaps[key];
      if (!this._banks[key]) {
        this._banks[key] = withTimeout(this._fetchBank(key), 40000)
          .then(buffer => this.bankMaps[key] = buffer)
          .catch(() => null)
          .finally(() => { delete this._banks[key]; });
      }
      return this._banks[key];
    }

    setSoundSet(key) {
      if (!SOUND_SETS[key]) return;
      this.setKey = key;
    }

    _events(arr) {
      const notes = JZ.assignVoices(arr, performedNotes(arr), this.setKey);
      return JZ.studio.score(notes, arr.sound, arr.piano);
    }

    _readyEvents(arr) {
      const notes = this._events(arr);
      for (const { voice } of notes) {
        if (voice.bank && !this.bankMaps[voice.bank] && this.bankMaps.gs) voice.bank = 'gs';
      }
      if (arr.controls) JZ.gm.sustainSamples(notes, arr.controls, arr.total);
      return notes;
    }

    // MIDI와 악보는 원래 음표를 유지하고 실제 연주할 음표에 필요한 샘플만 받는다.
    _needs(arr) {
      const banks = new Map();
      for (const { sample, voice } of this._events(arr)) {
        if (sample) {
          banks.set(sample.key, { c5: '피아노', bass: '더블베이스', kit: '드럼' }[sample.voice]);
          if (sample.tail) banks.set(sample.tail, '피아노 잔향');
        } else if (voice.bank) {
          banks.set(voice.bank, voice.bank === 'gs' ? 'GeneralUser GS' : SOUND_LABEL[voice.alias] || JZ.GM_NAMES[voice.program]);
        } else if (voice.kit) {
          for (const d of KIT_FOR[SOUND_SETS[voice.key].drums] || []) banks.set('vcsl/' + d, '드럼');
        }
      }
      return [...banks].filter(([key]) => !this.bankMaps[key]);
    }

    async prepare(arr, onStatus = () => {}) {
      const needs = this._needs(arr);
      const set = SOUND_SETS[arr.setKey || this.setKey];
      let next = 0, done = 0;
      const progress = () => onStatus(`${set.name} 소리를 불러오는 중입니다… (${done}/${needs.length})`);
      if (needs.length) progress();
      // 곡 전체에 쓰인 파일 수와 무관하게 동시 디코딩 수를 제한한다.
      const worker = async () => {
        while (next < needs.length) {
          const [key] = needs[next++];
          await this._loadBank(key);
          done++;
          if (done % 8 === 0 || done === needs.length) progress();
        }
      };
      await Promise.all(Array.from({ length: Math.min(8, needs.length) }, worker));
      const missing = needs.filter(([key]) => !this.bankMaps[key]);
      // 온라인 음원이 없어도 선택한 악기 번호를 내장 사운드폰트로 연주한다.
      if (missing.some(([key]) => !key.startsWith('studio/') && !key.startsWith('vcsl/'))) {
        await this._loadBank('gs');
      }
      if (this._events(arr).some(n => n.voice.bank && (n.voice.bank === 'gs' || !this.bankMaps[n.voice.bank]))) {
        if (!this.bankMaps.gs) throw new Error('GeneralUser GS 음원을 불러오지 못했습니다.');
        if (this.g && !this.g.gs) {
          this._connecting ??= withTimeout(JZ.gm.attach(this.g, this.bankMaps.gs), 15000)
            .finally(() => { this._connecting = null; });
          await this._connecting;
        }
      }
      return [...new Set(missing.map(([, label]) => label))];
    }

    play(arr, fromBeat = 0, loopEnd = null, offsetBeats = 0) {
      this.stop();
      const T = Tone.Transport;
      this.g.route?.(arr);
      this.g.applyFx(arr.fx);
      if (arr.fx && arr.fx.crackle) this.g.crackle.start();
      this.spb = 60 / arr.bpm;
      this.fromBeat = fromBeat;
      if (loopEnd != null) {
        T.setLoopPoints(0, (loopEnd - fromBeat) * this.spb);
        T.loop = true;
      }
      const notes = this._readyEvents(arr);
      if (arr.controls) {
        const gs = notes.some(n => n.voice.bank === 'gs');
        for (const n of notes) {
          if (n.voice.controlled && n.voice.bank !== 'gs') this.g.channels.get(n.voice.channel);
        }
        for (const c of arr.controls) {
          const at = Math.max(0, c.time - fromBeat * this.spb);
          T.schedule(time => {
            if (gs) this.g.gs.postMessage([{ ...c, time }]);
            this.g.channels.control(c, time);
          }, at);
        }
      }
      for (const n of notes) {
        // 경계보다 살짝 앞당긴 타격음은 첫 박에 붙이고, 길게 끌던 음은 남은 만큼 복원한다.
        if (loopEnd != null && n.start >= loopEnd - 0.03) continue;
        const offset = n.start - fromBeat;
        const held = offset < -0.03;
        if (held && (n.voice.kit || n.dur + offset <= 0.01)) continue;
        const at = Math.max(0, offset) * this.spb;
        let dur = Math.max(arr.tracks ? 0.001 : 0.04, (held ? n.dur + offset : n.dur) * this.spb);
        if (loopEnd != null) dur = Math.min(dur, (loopEnd - fromBeat) * this.spb - at);
        T.schedule((time) => {
          if (!this.muted[n.mix]) this.g.trigger(n, time, dur, held ? -offset * this.spb : 0);
        }, at);
      }
      if (loopEnd == null) T.schedule((time) => Tone.Draw.schedule(() => this._finished(), time), (arr.total - fromBeat) * this.spb + 1.5);
      T.start('+0.08', offsetBeats * this.spb);
      this.playing = true;
    }

    // 오디오 파일로 들어온 곡의 원본 소리
    playAudio(buffer, offset = 0) {
      this.stop();
      this.g.applyFx(null);
      const p = new Tone.Player(buffer).connect(this.g.bus(0, 0));
      p.onstop = () => {
        if (this._audio === p) this._finished();
      };
      this._audio = p;
      this.audioStart = Tone.now() + 0.05;
      p.start(this.audioStart, offset);
      this.spb = 1;
      this.fromBeat = offset;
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
      this.g.gs?.postMessage('stop');
      this.g.channels?.reset();
      for (const inst of Object.values(this.g.insts)) {
        if (inst.releaseAll) inst.releaseAll();
        else if (inst instanceof Tone.MonoSynth) inst.triggerRelease();
      }
      if (this.g.crackle.state === 'started') this.g.crackle.stop();
    }

    position() {
      if (this._audio) return this.fromBeat + Math.max(0, Tone.now() - this.audioStart);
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
      await this.prepare(arr, onStatus);
      const duration = arr.total * 60 / arr.bpm + 3;
      const notes = this._readyEvents(arr).filter(n => !muted[n.mix]);
      const out = await renderOffline(this, arr, notes, duration, muted, onProgress);
      // 리미터를 넘는 순간 피크가 있으면 전체를 -1 dBFS로 낮춰 파일에서 잘리지 않게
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

  Object.assign(JZ, { Player, performedNotes, defaultMix, SOUND_SETS, CREDITS });
})(typeof window !== 'undefined' ? window : globalThis);
