// Tone.js 재생기.
// 기본: 피아노(Salamander 샘플), 업라이트 느낌의 신스 베이스, 드럼 키트.
// 스타일별: 로즈·클라비넷(합성), 나일론 기타·일렉 베이스(필요할 때 샘플 로드), 브러시, 로파이 필터.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  const PIANO_BASE = 'https://tonejs.github.io/audio/salamander/';
  const KIT_BASE = 'https://tonejs.github.io/audio/drum-samples/acoustic-kit/';
  const INST_BASE = 'https://nbrosowsky.github.io/tonejs-instruments/samples/';
  const PIANO_NOTES = ['A1', 'C2', 'D#2', 'F#2', 'A2', 'C3', 'D#3', 'F#3', 'A3', 'C4', 'D#4', 'F#4', 'A4', 'C5', 'D#5', 'F#5', 'A5', 'C6', 'D#6', 'F#6', 'A6', 'C7'];
  const NYLON_FILES = ['B2', 'D3', 'Fs3', 'A3', 'Cs4', 'E4', 'Gs4', 'B4', 'Cs5', 'E5'];
  const EBASS_FILES = ['E1', 'G1', 'As1', 'Cs2', 'E2', 'G2', 'As2', 'Cs3', 'E3'];

  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

  // urls: { 음이름: 파일 } — 다 받으면 Sampler를 돌려준다
  function loadSampler(baseUrl, urls, release, ms) {
    return withTimeout(new Promise((resolve, reject) => {
      const s = new Tone.Sampler({ urls, baseUrl, release, onload: () => resolve(s), onerror: reject });
    }), ms);
  }

  // 파일 이름의 's'(샵)를 음이름의 '#'으로: Cs3 → C#3
  function urlsFor(files) {
    const urls = {};
    for (const f of files) urls[f[1] === 's' ? f[0] + '#' + f.slice(2) : f] = f + '.mp3';
    return urls;
  }

  class Player {
    constructor() {
      this.muted = {};
      this.playing = false;
      this.onEnd = null;
      this.fromBeat = 0;
      this.spb = 0.5;
      this.usingFallback = false;
      this.sound = { lead: 'piano', comp: 'piano', bass: 'upright' };
    }

    init(onStatus) {
      if (!this._init) this._init = this._build(onStatus || (() => {}));
      return this._init;
    }

    async _build(onStatus) {
      await Tone.start();
      onStatus('loading');
      const limiter = new Tone.Limiter(-1).toDestination();
      // 로파이 스타일에서 내리는 마스터 로우패스
      this.tone = new Tone.Filter({ type: 'lowpass', frequency: 20000, rolloff: -12 }).connect(limiter);
      const glue = new Tone.Compressor({ threshold: -18, ratio: 2.5, attack: 0.02, release: 0.25 }).connect(this.tone);
      const verb = new Tone.Reverb({ decay: 2.6, preDelay: 0.02, wet: 1 }).connect(glue);
      const bus = (db, send) => {
        const v = new Tone.Volume(db).connect(glue);
        v.connect(new Tone.Gain(send).connect(verb));
        return v;
      };
      this._bus = bus;

      // 베이스: 필터 엔벨로프로 손가락 퉁김을 흉내 낸 업라이트 톤
      this.bass = new Tone.MonoSynth({
        oscillator: { type: 'triangle' },
        filter: { type: 'lowpass', Q: 1.5, rolloff: -24 },
        envelope: { attack: 0.004, decay: 0.5, sustain: 0.28, release: 0.16 },
        filterEnvelope: { attack: 0.002, decay: 0.2, sustain: 0.18, release: 0.2, baseFrequency: 90, octaves: 3.4, exponent: 2 },
      }).connect(bus(-9, 0.06));
      // 일렉 베이스 샘플을 못 받았을 때 쓰는 합성음
      this.ebassSynth = new Tone.MonoSynth({
        oscillator: { type: 'square' },
        filter: { type: 'lowpass', Q: 1, rolloff: -24 },
        envelope: { attack: 0.004, decay: 0.35, sustain: 0.55, release: 0.08 },
        filterEnvelope: { attack: 0.003, decay: 0.25, sustain: 0.3, release: 0.1, baseFrequency: 150, octaves: 2.4 },
      }).connect(bus(-17, 0.03));
      // 로파이 서브 베이스
      this.sub = new Tone.MonoSynth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.01, decay: 0.3, sustain: 0.85, release: 0.25 },
        filterEnvelope: { baseFrequency: 800, octaves: 0 },
      }).connect(bus(-15, 0.02));

      // 로즈: FM 합성 + 오토패너
      const rhodes = (db, send) => {
        const ep = new Tone.PolySynth(Tone.FMSynth, {
          harmonicity: 1,
          modulationIndex: 3.2,
          oscillator: { type: 'sine' },
          envelope: { attack: 0.003, decay: 2.4, sustain: 0.18, release: 0.9 },
          modulation: { type: 'sine' },
          modulationEnvelope: { attack: 0.002, decay: 0.5, sustain: 0.12, release: 0.6 },
        });
        ep.maxPolyphony = 24;
        ep.connect(new Tone.AutoPanner({ frequency: 3.2, depth: 0.35 }).start().connect(bus(db, send)));
        return ep;
      };
      this.rhodesLead = rhodes(0, 0.25);
      this.rhodesComp = rhodes(-4, 0.22);
      // 클라비넷: 좁은 펄스파를 밴드패스로
      this.clav = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'pulse', width: 0.3 },
        envelope: { attack: 0.002, decay: 0.22, sustain: 0.06, release: 0.05 },
      });
      this.clav.connect(new Tone.Filter({ type: 'bandpass', frequency: 1400, Q: 0.8 }).connect(bus(0, 0.08)));

      // 심벌·브러시·잡음
      this.ride = new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 1.1, release: 0.5 },
        harmonicity: 5.1, modulationIndex: 36, resonance: 5400, octaves: 1.2,
      }).connect(bus(-34, 0.2));
      this.crash = new Tone.MetalSynth({
        envelope: { attack: 0.002, decay: 2.6, release: 1.4 },
        harmonicity: 4.7, modulationIndex: 48, resonance: 3800, octaves: 1.8,
      }).connect(bus(-33, 0.3));
      this.ohat = new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 0.32, release: 0.1 },
        harmonicity: 5.1, modulationIndex: 32, resonance: 7000, octaves: 1,
      }).connect(bus(-34, 0.1));
      this.brush = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.06, decay: 0.25, sustain: 0.35, release: 0.2 } });
      this.brush.connect(new Tone.Filter({ type: 'bandpass', frequency: 2600, Q: 0.6 }).connect(bus(-24, 0.25)));
      this.pop = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.0005, decay: 0.006, sustain: 0, release: 0.004 } });
      this.pop.connect(new Tone.Filter({ type: 'highpass', frequency: 1200 }).connect(bus(-24, 0)));
      this.crackle = new Tone.Noise('pink');
      this.crackle.connect(new Tone.Filter({ type: 'bandpass', frequency: 3500, Q: 0.5 }).connect(new Tone.Volume(-44).connect(glue)));

      const pianoUrls = {};
      for (const n of PIANO_NOTES) pianoUrls[n] = n.replace('#', 's') + '.mp3';
      try {
        const buffers = await withTimeout(new Promise((resolve, reject) => {
          const b = new Tone.ToneAudioBuffers({ urls: pianoUrls, baseUrl: PIANO_BASE, onload: () => resolve(b), onerror: reject });
        }), 25000);
        const map = {};
        for (const n of PIANO_NOTES) map[n] = buffers.get(n);
        this.lead = new Tone.Sampler({ urls: map, release: 1.1 }).connect(bus(12, 0.32));
        this.comp = new Tone.Sampler({ urls: map, release: 0.8 }).connect(bus(-1, 0.28));
      } catch (e) {
        // 샘플을 못 받으면 합성 피아노로 계속 연주한다
        this.usingFallback = true;
        const synth = (db) => new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'fmtriangle', modulationType: 'sine', harmonicity: 2, modulationIndex: 1.2 },
          envelope: { attack: 0.005, decay: 1.2, sustain: 0.15, release: 0.9 },
        }).connect(bus(db, 0.3));
        this.lead = synth(-10);
        this.comp = synth(-18);
      }
      const [kit, rim] = await Promise.all([
        loadSampler(KIT_BASE, { C2: 'kick.mp3', D2: 'snare.mp3', 'F#2': 'hihat.mp3' }, 0.1, 15000).catch(() => null),
        // 크로스 스틱: 스네어 샘플을 높여서 짧게
        loadSampler(KIT_BASE, { D2: 'snare.mp3' }, 0.05, 15000).catch(() => null),
      ]);
      this.kit = kit;
      this.rim = rim;
      if (kit) kit.connect(bus(-16, 0.12));
      if (rim) rim.connect(bus(-14, 0.1));
      await verb.ready;
      onStatus(this.usingFallback ? 'fallback' : 'ready');
    }

    // 스타일에 필요한 샘플 악기를 처음 쓸 때 받는다 (실패하면 대체음)
    async prepare(sound, onStatus = () => {}) {
      if (sound.comp === 'nylon' && this._nylon === undefined) {
        onStatus('기타 소리를 불러오는 중입니다…');
        this._nylon = await loadSampler(INST_BASE + 'guitar-nylon/', urlsFor(NYLON_FILES), 0.6, 20000).catch(() => null);
        if (this._nylon) this._nylon.connect(this._bus(-11, 0.22));
      }
      if (sound.bass === 'electric' && this._ebass === undefined) {
        onStatus('일렉 베이스 소리를 불러오는 중입니다…');
        this._ebass = await loadSampler(INST_BASE + 'bass-electric/', urlsFor(EBASS_FILES), 0.12, 25000).catch(() => null);
        if (this._ebass) this._ebass.connect(this._bus(-3, 0.03));
      }
    }

    _leadFor() {
      return this.sound.lead === 'rhodes' ? this.rhodesLead : this.lead;
    }

    _compFor() {
      const c = this.sound.comp;
      if (c === 'rhodes') return this.rhodesComp;
      if (c === 'clav') return this.clav;
      if (c === 'nylon' && this._nylon) return this._nylon;
      return this.comp;
    }

    _bassFor() {
      const b = this.sound.bass;
      if (b === 'electric') return this._ebass || this.ebassSynth;
      if (b === 'sub') return this.sub;
      return this.bass;
    }

    _trigger(n, time, dur) {
      if (this.muted[n.part]) return;
      const f = Tone.Frequency(n.pitch, 'midi').toFrequency();
      switch (n.part) {
        case 'melody':
          this._leadFor().triggerAttackRelease(f, dur, time, n.vel);
          break;
        case 'original':
          this.lead.triggerAttackRelease(f, dur, time, n.vel);
          break;
        case 'comp':
          this._compFor().triggerAttackRelease(f, dur, time, n.vel);
          break;
        case 'bass':
          this._bassFor().triggerAttackRelease(f, dur, time, n.vel);
          break;
        case 'drums':
          switch (n.drum) {
            case 'ride': this.ride.triggerAttackRelease(330, 0.08, time, n.vel); break;
            case 'crash': this.crash.triggerAttackRelease(280, 1.2, time, n.vel); break;
            case 'ohat': this.ohat.triggerAttackRelease(620, 0.2, time, n.vel); break;
            case 'brush': this.brush.triggerAttackRelease(dur, time, n.vel); break;
            case 'pop': this.pop.triggerAttackRelease(0.01, time, n.vel); break;
            case 'rim':
              if (this.rim) this.rim.triggerAttackRelease('B2', 0.06, time, n.vel);
              break;
            default:
              if (this.kit) this.kit.triggerAttack({ kick: 'C2', snare: 'D2', hat: 'F#2' }[n.drum], time, n.vel);
          }
          break;
      }
    }

    // arr: { bpm, total, notes, sound?, fx? } — 시작 박(fromBeat)부터 재생
    play(arr, fromBeat = 0) {
      this.stop();
      const T = Tone.Transport;
      this.sound = arr.sound || { lead: 'piano', comp: 'piano', bass: 'upright' };
      const fx = arr.fx || {};
      this.tone.frequency.rampTo(fx.lowpass || 20000, 0.1);
      if (fx.crackle) this.crackle.start();
      this.spb = 60 / arr.bpm;
      this.fromBeat = fromBeat;
      for (const n of arr.notes) {
        if (n.start < fromBeat - 0.02) continue;
        const at = (n.start - fromBeat) * this.spb;
        const dur = Math.max(0.04, n.dur * this.spb);
        T.schedule((time) => this._trigger(n, time, dur), at);
      }
      T.schedule((time) => Tone.Draw.schedule(() => this._finished(), time), (arr.total - fromBeat) * this.spb + 1.5);
      T.start('+0.08');
      this.playing = true;
    }

    _finished() {
      this.stop();
      if (this.onEnd) this.onEnd();
    }

    stop() {
      const T = Tone.Transport;
      T.stop();
      T.cancel(0);
      for (const k of ['lead', 'comp', 'rhodesLead', 'rhodesComp', 'clav', '_nylon', '_ebass']) if (this[k]) this[k].releaseAll();
      for (const k of ['bass', 'ebassSynth', 'sub']) if (this[k]) this[k].triggerRelease();
      if (this.crackle && this.crackle.state === 'started') this.crackle.stop();
      this.playing = false;
    }

    position() {
      return this.fromBeat + Math.max(0, Tone.Transport.seconds) / this.spb;
    }
  }

  // 편곡 → MIDI 파일 (Uint8Array). 악기 번호는 스타일의 소리에 맞춘 GM 프로그램
  const GM_PROGRAM = { piano: 0, rhodes: 4, clav: 7, nylon: 24, upright: 32, electric: 33, sub: 38 };

  function exportMidi(arr, muted) {
    const midi = new Midi();
    midi.header.setTempo(arr.bpm);
    midi.header.timeSignatures.push({ ticks: 0, timeSignature: [arr.meter, 4], measures: 0 });
    midi.header.name = arr.name + ' (jazz)';
    midi.header.update();
    const ppq = midi.header.ppq;
    const sound = arr.sound || { lead: 'piano', comp: 'piano', bass: 'upright' };
    const parts = [
      ['melody', 'Melody', 0, GM_PROGRAM[sound.lead]],
      ['comp', 'Comping', 1, GM_PROGRAM[sound.comp]],
      ['bass', 'Bass', 2, GM_PROGRAM[sound.bass]],
      ['drums', 'Drums', 9, 0],
    ];
    for (const [part, name, channel, program] of parts) {
      if (muted[part]) continue;
      const tr = midi.addTrack();
      tr.name = name;
      tr.channel = channel;
      tr.instrument.number = program;
      for (const n of arr.notes) {
        if (n.part !== part || n.pitch <= 0) continue;
        tr.addNote({ midi: n.pitch, ticks: Math.round(n.start * ppq), durationTicks: Math.max(1, Math.round(n.dur * ppq)), velocity: n.vel });
      }
    }
    return midi.toArray();
  }

  Object.assign(JZ, { Player, exportMidi });
})(typeof window !== 'undefined' ? window : globalThis);
