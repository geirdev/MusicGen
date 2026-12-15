// 브라우저와 오프라인 렌더 창에서 함께 쓰는 MIDI, WAV, MP3 인코더
(function (root) {
  const JZ = root.JZ;
  const LAME_URL = 'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js';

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

  // @tonejs/midi 2.x는 문자열의 각 문자를 한 바이트로 기록한다.
  const midiText = (name) => Array.from(new TextEncoder().encode(name), b => String.fromCharCode(b)).join('');

  // 한 트랙 안에서도 악기와 뱅크가 바뀔 수 있다. 변경 이벤트를 해당 타건 바로 앞에 쓴다.
  function exportEnsemble(arr, muted) {
    const ppq = 480;
    const conductor = [
      { type: 'trackName', text: midiText(arr.name) },
      { type: 'setTempo', microsecondsPerBeat: Math.round(60000000 / arr.bpm) },
      { type: 'timeSignature', numerator: arr.meter, denominator: 4, metronome: 24, thirtyseconds: 8 },
      { type: 'endOfTrack' },
    ].map(e => ({ ...e, deltaTime: 0 }));
    const lines = arr.tracks.map(() => []);
    const current = new Map();
    const channelLines = new Map();
    // 프로그램은 채널 상태다. 채널을 공유하는 트랙도 파일에서 읽힐 순서로 비교한다.
    const attacks = arr.notes.map(n => ({ n, tick: Math.round(n.start * ppq) }))
      .sort((a, b) => a.tick - b.tick || a.n.track - b.n.track);
    for (const { n, tick } of attacks) {
      const { channel } = arr.tracks[n.track];
      if (muted[JZ.mixKey(arr.tracks[n.track])]) continue;
      const events = lines[n.track];
      const patch = JZ.trackPatch(arr, n), prev = current.get(channel);
      // 첫 악기를 0틱에 선언한다. 첫 음이 늦어도 앞선 채널 설정이 빈 피아노 트랙으로 분리되지 않는다.
      const at = prev ? tick : 0;
      const order = prev ? 1 : -1;
      if (!prev) channelLines.set(channel, events);
      if ((prev?.bank ?? 0) !== patch.bank) {
        events.push({ tick: at, order, type: 'controller', channel, controllerType: 0, value: patch.bank >> 7 },
          { tick: at, order, type: 'controller', channel, controllerType: 32, value: patch.bank & 127 });
      }
      if (!prev || prev.program !== patch.program || prev.bank !== patch.bank) {
        events.push({ tick: at, order, type: 'programChange', channel, programNumber: patch.program });
        current.set(channel, patch);
      }
      events.push({ tick, type: 'noteOn', channel, noteNumber: n.pitch, velocity: Math.max(1, Math.round(n.vel * 127)) },
        { tick: tick + Math.max(1, Math.round(n.dur * ppq)), type: 'noteOff', channel, noteNumber: n.pitch, velocity: 0 });
    }
    for (const { channel, beat, cc, value } of arr.controls || []) {
      channelLines.get(channel)?.push({ tick: Math.round(beat * ppq), order: 0, type: 'controller', channel, controllerType: cc, value });
    }
    const tracks = [conductor];
    lines.forEach((events, i) => {
      if (!events.length) return;
      let last = 0;
      const track = [{ type: 'trackName', text: midiText(arr.tracks[i].name || 'Track ' + (i + 1)), deltaTime: 0 }];
      // 일반 컨트롤러는 같은 틱의 타건보다 먼저 적용한다. 뱅크와 프로그램 변경은 타건 순서를 지킨다.
      events.sort((a, b) => a.tick - b.tick || (a.order ?? 1) - (b.order ?? 1));
      for (const { tick, order, ...event } of events) {
        track.push({ ...event, deltaTime: tick - last });
        last = tick;
      }
      track.push({ type: 'endOfTrack', deltaTime: 0 });
      tracks.push(track);
    });
    return Uint8Array.from(MidiFile.writeMidi({ header: { format: 1, ticksPerBeat: ppq }, tracks }));
  }

  function exportMidi(arr, muted = {}) {
    if (arr.ensemble) return exportEnsemble(arr, muted);
    const midi = new Midi();
    midi.header.setTempo(arr.bpm);
    midi.header.timeSignatures.push({ ticks: 0, timeSignature: [arr.meter, 4], measures: 0 });
    midi.header.name = midiText(arr.name);
    midi.header.update();
    const ppq = midi.header.ppq;
    const programs = JZ.partPrograms(arr);
    for (const part in programs) programs[part] = arr.voices?.[part]?.program ?? programs[part];
    const splitHands = arr.piano && programs.melody !== programs.comp;
    const parts = arr.piano
      ? [['melody', 'Piano RH', 0], ['comp', 'Piano LH', splitHands ? 1 : 0]]
      : [
        ['melody', 'Melody', 0],
        ['comp', 'Comping', 1],
        ['bass', 'Bass', 2],
        ['drums', 'Drums', 9],
      ];
    let wrotePedal = false;
    for (const [part, name, channel] of parts) {
      if (muted[part]) continue;
      const notes = arr.notes.filter((n) => n.part === part && n.pitch > 0);
      if (!notes.length) continue;
      const tr = midi.addTrack();
      tr.name = name;
      tr.channel = channel;
      tr.instrument.number = programs[part];
      if (arr.piano && (splitHands || !wrotePedal) && arr.pedal?.length) {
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

  Object.assign(JZ, { exportMidi, exportSongMidi, encodeWav, encodeMp3 });
})(typeof window !== 'undefined' ? window : globalThis);
