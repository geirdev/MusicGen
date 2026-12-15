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
    const { channel, program } = n.voice;
    const off = { channel, pitch: n.pitch, original: n.part === 'original' };
    return [{ ...off, program, velocity: Math.max(1, Math.round(n.vel * 127)), time },
      { ...off, time: time + dur }];
  }

  function offlineEvents(arr, notes) {
    const events = [...(arr.controls || [])];
    const spb = 60 / arr.bpm;
    for (const n of notes) events.push(...noteEvents(n, n.start * spb, n.dur * spb));
    return events.sort((a, b) => a.time - b.time);
  }

  async function attach(g, bank, events) {
    const context = Tone.getContext();
    const audio = context.rawContext;
    await loadModules(audio);
    const options = {
      numberOfInputs: 0, numberOfOutputs: 5, outputChannelCount: [2, 2, 2, 2, 2],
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
    for (const [i, part] of ['melody', 'comp', 'bass', 'drums'].entries()) {
      Tone.connect(node, g.bus([9, 4, 7, 5][i], [0.2, 0.16, 0.05, 0.06][i], part), i + 1);
    }
    await ready;
    g.gs = node.port;
  }

  JZ.gm = { attach, noteEvents, offlineEvents };
})(typeof window !== 'undefined' ? window : globalThis);
