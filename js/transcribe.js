// 오디오(WAV·MP3 등) → MIDI 입력.
// Spotify Basic Pitch(Apache 2.0, TensorFlow.js)로 음표를 뽑고, 음 시작점으로 템포와 박 위치를 추정해
// JZ.fromMidi와 같은 입력 형식으로 돌려준다. 모델은 처음 쓸 때만 받는다.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  const MAX_SECONDS = 600;

  async function detectNotes(mono, onProgress, signal) {
    signal.throwIfAborted();
    const worker = new Worker('js/pitch-worker.js', { type: 'module' });
    let abort;
    try {
      return await new Promise((resolve, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        worker.onerror = () => reject(new Error('음표 분석을 시작하지 못했습니다.'));
        worker.onmessage = ({ data }) => {
          if (data.error) reject(new Error(data.error));
          else if (data.notes) resolve(data.notes);
          else onProgress({ stage: 'transcribe', p: data.p });
        };
        const samples = mono.getChannelData(0).slice();
        worker.postMessage(samples, [samples.buffer]);
      });
    } finally {
      signal.removeEventListener('abort', abort);
      worker.terminate();
    }
  }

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
    const end = notes.reduce((m, n) => Math.max(m, n.t), 0) + 1;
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
  async function transcribeAudio(file, onProgress = () => {}, signal = new AbortController().signal) {
    onProgress({ stage: 'decode', p: 0 });
    const audio = await decode(file);
    signal.throwIfAborted();
    if (audio.duration > MAX_SECONDS) throw new Error('10분이 넘는 오디오는 아직 바꿀 수 없습니다. 앞부분만 잘라서 넣어 주세요.');
    if (audio.duration < 2) throw new Error('오디오가 너무 짧습니다 (2초 미만).');
    const mono = await toMono22k(audio);
    signal.throwIfAborted();

    onProgress({ stage: 'model', p: 0 });
    const events = await detectNotes(mono, onProgress, signal);
    signal.throwIfAborted();
    onProgress({ stage: 'beat', p: 0 });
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
    const lead = Math.ceil(Math.max(0, -notes.reduce((m, n) => Math.min(m, n.start), 0)));
    if (lead) notes = notes.map((n) => ({ ...n, start: n.start + lead }));
    const count = (k) => notes.filter((n) => n.track === k).length;
    return {
      name: file.name.replace(/\.[^.]+$/, ''),
      bpm, period, origin: phase - lead * period,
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

  // 원본 추정 시각에서 다시 계산해 여러 번 조절해도 오차가 누적되지 않게 한다.
  function retimeAudio(input, grid) {
    if (!grid) return input;
    const { bpm, offset, meter } = grid;
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300 || !Number.isFinite(offset)
      || offset < -2000 || offset > 600000 || ![3, 4].includes(meter)) throw new Error('박자 보정 값을 확인해 주세요.');
    const period = input.period || 60 / input.bpm;
    const notes = input.notes.map(n => ({
      ...n, start: (n.start * period + (input.origin || 0) - offset / 1000) * bpm / 60,
      dur: n.dur * period * bpm / 60,
    }));
    const first = notes.reduce((t, n) => Math.min(t, n.start), 0);
    const pad = Math.ceil((-first - 0.05) / meter) * meter;
    for (const n of notes) n.start = Math.max(0, n.start + pad);
    return { ...input, bpm, notes, timeSigs: [{ beat: 0, num: meter, den: 4 }] };
  }

  Object.assign(JZ, { transcribeAudio, retimeAudio, AUDIO_EXT });
})(typeof window !== 'undefined' ? window : globalThis);
