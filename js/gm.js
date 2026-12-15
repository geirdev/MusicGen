// 실시간 그래프와 WAV/MP3 렌더 그래프가 같은 MIDI 이벤트와 출력 경로를 쓴다.
(function (root) {
  const JZ = root.JZ;
  const modules = new WeakMap();

  function loadModules(audio) {
    if (!modules.has(audio)) {
      const add = path => audio.audioWorklet.addModule(new URL(path, document.baseURI).href);
      modules.set(audio, add('vendor/gm/spessasynth.js').then(() => add('js/gm-worklet.js'))
        .catch(err => { modules.delete(audio); throw err; }));
    }
    return modules.get(audio);
  }

  function noteEvents(n, time, dur) {
    const { channel, program, midiBank } = n.voice;
    const off = { channel, pitch: n.pitch, original: n.part === 'original' };
    return [{ ...off, program, midiBank, velocity: Math.max(1, Math.round(n.vel * 127)), time },
      { ...off, time: time + dur }];
  }

  function offlineEvents(arr, notes) {
    const events = [...(arr.controls || [])];
    const spb = 60 / arr.bpm;
    for (const n of notes) events.push(...noteEvents(n, n.start * spb, n.dur * spb));
    return events.sort((a, b) => a.time - b.time);
  }

  // GS는 페달을 직접 처리한다. 샘플러로 교체한 채널만 페달을 뗄 때까지 늘린다.
  function sustainSamples(notes, controls, end) {
    const pedals = new Map();
    for (const c of controls) {
      if (c.cc !== 64) continue;
      if (!pedals.has(c.channel)) pedals.set(c.channel, []);
      const changes = pedals.get(c.channel);
      if ((c.value >= 64) !== !!(changes.length % 2)) changes.push(c.original ? c.time : c.beat ?? c.time);
    }
    if (!pedals.size) return;
    const next = new Map();
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      const { channel, bank, kit } = n.voice;
      const times = pedals.get(channel);
      if (!times || kit || bank === 'gs') continue;
      const key = channel * 128 + n.pitch;
      let lo = 0, hi = times.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= n.start + n.dur) lo = mid + 1;
        else hi = mid;
      }
      if (lo % 2) n.dur = Math.max(n.dur, Math.min(times[lo] ?? end, next.get(key) ?? end) - n.start);
      next.set(key, n.start);
    }
  }

  function sampleChannels(output) {
    const buses = new Map();
    function get(channel) {
      if (!buses.has(channel)) {
        const pan = new Tone.Panner({ pan: 0, channelCount: 2 }).connect(output(channel));
        const expression = new Tone.Gain(1).connect(pan);
        const input = new Tone.Gain(1).connect(expression);
        buses.set(channel, { input, pan, expression });
      }
      return buses.get(channel);
    }
    function control(c, time) {
      const bus = buses.get(c.channel);
      if (!bus) return;
      if (c.cc === 7) bus.input.gain.setValueAtTime((c.value / 100) ** 2, time);
      if (c.cc === 11) bus.expression.gain.setValueAtTime((c.value / 127) ** 2, time);
      if (c.cc === 10) bus.pan.pan.setValueAtTime((c.value - 64) / (c.value < 64 ? 64 : 63), time);
    }
    function reset() {
      for (const { input, pan, expression } of buses.values()) {
        for (const param of [input.gain, pan.pan, expression.gain]) {
          param.cancelScheduledValues(0);
          param.value = param === pan.pan ? 0 : 1;
        }
      }
    }
    return { get, control, reset };
  }

  async function attach(g, bank, events) {
    const context = Tone.getContext();
    const audio = context.rawContext;
    await loadModules(audio);
    const options = {
      numberOfInputs: 0, numberOfOutputs: 17, outputChannelCount: Array(17).fill(2),
      processorOptions: { bank, events },
    };
    // Tone의 실시간 Context는 표준화된 래퍼를, 오프라인 렌더는 네이티브 Context를 사용한다.
    const node = events ? new AudioWorkletNode(audio, 'musicgen-gs', options)
      : context.createAudioWorkletNode('musicgen-gs', options);
    const ready = new Promise((resolve, reject) => {
      node.port.onmessage = ({ data }) => { if (data === 'ready') resolve(); };
      node.onprocessorerror = () => reject(new Error('GeneralUser GS 음원을 시작하지 못했습니다.'));
    });
    Tone.connect(node, g.bus(6, 0), 0);
    for (let ch = 0; ch < 16; ch++) {
      const [db, send] = ({ 0: [9, 0.2], 1: [4, 0.16], 2: [7, 0.05], 9: [5, 0.06] })[ch] || [6, 0.14];
      Tone.connect(node, g.bus(db, send, ch), ch + 1);
    }
    await ready;
    g.gs = node.port;
  }

  JZ.gm = { attach, noteEvents, offlineEvents, sampleChannels, sustainSamples };
})(typeof window !== 'undefined' ? window : globalThis);
