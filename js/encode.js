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

  Object.assign(JZ, { exportMidi, exportSongMidi, encodeWav, encodeMp3 });
})(typeof window !== 'undefined' ? window : globalThis);
