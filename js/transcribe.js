// 오디오(WAV·MP3 등) → MIDI 입력.
// Spotify Basic Pitch(Apache 2.0, TensorFlow.js)로 음표를 뽑고, 음 시작점으로 템포와 박 위치를 추정해
// JZ.fromMidi와 같은 입력 형식으로 돌려준다. 모델은 처음 쓸 때만 받는다.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  const BP_URL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/+esm';
  const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/model/model.json';
  const MAX_SECONDS = 600;
  let lib = null, model = null;

  async function decode(file) {
    const data = await file.arrayBuffer();
    const ctx = new OfflineAudioContext(1, 1, 44100);
    try {
      return await ctx.decodeAudioData(data);
    } catch (e) {
      throw new Error('이 오디오 파일을 읽지 못했습니다. WAV, MP3, M4A, OGG, FLAC 파일인지 확인해 주세요.');
    }
  }

  // Basic Pitch는 22050 Hz 모노 입력을 받는다
  async function toMono22k(buffer) {
    const off = new OfflineAudioContext(1, Math.ceil(buffer.duration * 22050), 22050);
    const src = off.createBufferSource();
    src.buffer = buffer;
    src.connect(off.destination);
    src.start();
    return off.startRendering();
  }

  // 음 시작 세기 곡선의 자기상관으로 템포를, 격자에 가장 잘 맞는 위치로 첫 박을 찾는다
  function estimateBeat(notes) {
    const hop = 0.01;
    const end = Math.max(...notes.map((n) => n.t)) + 1;
    const env = new Float32Array(Math.ceil(end / hop) + 2);
    for (const n of notes) env[Math.round(n.t / hop)] += n.amp;
    const sm = new Float32Array(env.length);
    for (let i = 1; i < env.length - 1; i++) sm[i] = env[i] * 0.5 + (env[i - 1] + env[i + 1]) * 0.25;
    const at = (x) => {
      const i = Math.floor(x), fr = x - i;
      return i + 1 < sm.length ? sm[i] * (1 - fr) + sm[i + 1] * fr : 0;
    };
    let best = { bpm: 120, score: -Infinity };
    for (let bpm = 60; bpm <= 200; bpm += 0.5) {
      const lag = 60 / bpm / hop;
      let s = 0;
      for (let i = 0; i + lag * 2 < sm.length; i += 1) if (sm[i]) s += sm[i] * (at(i + lag) + 0.5 * at(i + 2 * lag));
      // 사람이 느끼는 템포(100~130 근처)를 약간 선호
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 115) / 0.7, 2));
      s *= 0.6 + 0.4 * prior;
      if (s > best.score) best = { bpm, score: s };
    }
    const period = 60 / best.bpm;
    let bestPhase = 0, bestFit = -Infinity;
    for (let ph = 0; ph < period; ph += 0.005) {
      let fit = 0;
      for (const n of notes) {
        const d = ((n.t - ph) / period) % 1;
        const dist = Math.min(d, 1 - d) * period;
        fit += n.amp * Math.exp(-(dist * dist) / (2 * 0.025 * 0.025));
      }
      if (fit > bestFit) { bestFit = fit; bestPhase = ph; }
    }
    return { bpm: Math.round(best.bpm), period, phase: bestPhase };
  }

  // onProgress({ stage: 'decode'|'model'|'transcribe'|'beat', p: 0..1 })
  async function transcribeAudio(file, onProgress = () => {}) {
    onProgress({ stage: 'decode', p: 0 });
    const audio = await decode(file);
    if (audio.duration > MAX_SECONDS) throw new Error('10분이 넘는 오디오는 아직 바꿀 수 없습니다. 앞부분만 잘라서 넣어 주세요.');
    if (audio.duration < 2) throw new Error('오디오가 너무 짧습니다 (2초 미만).');
    const mono = await toMono22k(audio);

    onProgress({ stage: 'model', p: 0 });
    try {
      lib = lib || (await import(BP_URL));
      model = model || new lib.BasicPitch(MODEL_URL);
    } catch (e) {
      lib = null;
      model = null;
      throw new Error('변환 모델을 받지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    }
    const frames = [], onsets = [], contours = [];
    await model.evaluateModel(mono, (f, o, c) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    }, (p) => onProgress({ stage: 'transcribe', p }));

    onProgress({ stage: 'beat', p: 0 });
    // 너무 짧은 잡음 음표는 버린다 (최소 약 0.09초)
    const events = lib.noteFramesToTime(lib.addPitchBendsToNoteEvents(contours, lib.outputToNotesPoly(frames, onsets, 0.45, 0.3, 8, true, null, null, true)));
    const raw = events
      .filter((e) => e.pitchMidi >= 28 && e.pitchMidi <= 100 && e.amplitude > 0.12)
      .map((e) => ({ t: e.startTimeSeconds, d: e.durationSeconds, pitch: e.pitchMidi, amp: e.amplitude }));
    if (raw.length < 8) throw new Error('오디오에서 음을 거의 찾지 못했습니다. 악기 소리가 또렷한 녹음일수록 잘 바뀝니다.');

    const { bpm, period, phase } = estimateBeat(raw);
    let notes = raw.map((n) => ({
      pitch: n.pitch,
      start: (n.t - phase) / period,
      dur: Math.max(0.1, n.d / period),
      vel: Math.min(1, 0.3 + n.amp * 0.7),
      // 높은 음과 낮은 음을 나눠 두면 멜로디 고르기가 쉬워진다
      track: n.pitch >= 55 ? 0 : 1,
    }));
    const lead = Math.ceil(Math.max(0, -Math.min(...notes.map((n) => n.start))));
    if (lead) notes = notes.map((n) => ({ ...n, start: n.start + lead }));
    const count = (k) => notes.filter((n) => n.track === k).length;
    return {
      name: file.name.replace(/\.[^.]+$/, ''),
      bpm,
      timeSigs: [{ beat: 0, num: 4, den: 4 }],
      notes,
      tracks: [
        { name: '오디오 높은 음', count: count(0), isDrum: false, program: 0, instrument: 'Audio' },
        { name: '오디오 낮은 음', count: count(1), isDrum: false, program: 0, instrument: 'Audio' },
      ],
      audio,
      source: 'audio',
    };
  }

  const AUDIO_EXT = /\.(wav|mp3|m4a|aac|ogg|oga|flac|webm)$/i;

  Object.assign(JZ, { transcribeAudio, AUDIO_EXT });
})(typeof window !== 'undefined' ? window : globalThis);
