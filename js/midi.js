// 파일 트랙과 MIDI 채널을 함께 구분한다. 한 트랙에 여러 채널이 있어도,
// 연주 도중 악기가 바뀌어도 원곡의 각 음이 시작될 때의 악기를 기억한다.
(function (root) {
  const JZ = root.JZ;

  function eventsOf(file) {
    const events = [];
    file.tracks.forEach((track, index) => {
      let ticks = 0;
      for (const event of track) {
        ticks += event.deltaTime;
        events.push({ event, index, ticks });
      }
    });
    return events.sort((a, b) => a.ticks - b.ticks);
  }

  function trackName(track) {
    const name = track.find(e => e.type === 'trackName')?.text || '';
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(name, c => c.charCodeAt(0)));
    } catch { return name; }
  }

  function importMidi(bytes, name) {
    const file = MidiFile.parseMidi(bytes);
    const ppq = file.header.ticksPerBeat;
    if (!ppq) throw new Error('박자 단위로 저장된 MIDI 파일을 선택해 주세요. SMPTE 시간 코드는 지원하지 않습니다.');
    const tracks = [], byPart = new Map(), controls = [], tempos = [], timeSignatures = [];
    const programs = new Uint8Array(16), held = new Map();
    const pendingBank = new Uint16Array(16), banks = new Uint16Array(16);
    file.tracks.forEach((track, index) => {
      const title = trackName(track);
      for (const { type, channel } of track) {
        const id = index * 16 + channel;
        if (type !== 'noteOn' || byPart.has(id)) continue;
        const part = { name: title, channel, index, notes: [] };
        byPart.set(id, part);
        tracks.push(part);
      }
    });
    for (const { event: e, index, ticks } of eventsOf(file)) {
      const { channel, noteNumber } = e;
      const key = (index * 16 + channel) * 128 + noteNumber;
      const beat = ticks / ppq;
      switch (e.type) {
        case 'setTempo':
          if (e.microsecondsPerBeat) tempos.push({ ticks, bpm: 60000000 / e.microsecondsPerBeat });
          break;
        case 'timeSignature':
          timeSignatures.push({ ticks, timeSignature: [e.numerator, e.denominator] });
          break;
        case 'programChange':
          programs[channel] = e.programNumber;
          banks[channel] = pendingBank[channel];
          break;
        case 'controller':
          if (e.controllerType === 0) pendingBank[channel] = e.value * 128 + pendingBank[channel] % 128;
          if (e.controllerType === 32) pendingBank[channel] = (pendingBank[channel] & ~127) + e.value;
          controls.push({ beat, channel, cc: e.controllerType, value: e.value });
          break;
        case 'pitchBend':
          controls.push({ beat, channel, bend: e.value + 8192 });
          break;
        case 'noteOn': {
          const tr = byPart.get(index * 16 + channel);
          const program = programs[channel];
          tr.instrument ??= { number: program };
          const note = { midi: noteNumber, ticks, durationTicks: 1, velocity: e.velocity / 127, program };
          if (banks[channel]) note.bank = banks[channel];
          tr.notes.push(note);
          if (!held.has(key)) held.set(key, []);
          held.get(key).push(note);
          break;
        }
        case 'noteOff': {
          const note = held.get(key)?.shift();
          if (note) note.durationTicks = Math.max(1, ticks - note.ticks);
          break;
        }
      }
    }
    const input = JZ.fromMidi({ header: { ppq, tempos, timeSignatures }, tracks }, name);
    input.controls = controls;
    input.tracks.forEach((track, i) => {
      track.fileTrack = tracks[i].index;
      track.changes = tracks[i].notes.some(n => n.program !== track.program);
    });
    return input;
  }

  // 원본 음표는 양자화하지 않는다. 템포 이벤트를 초 단위로 풀어 공통 재생기에 넘긴다.
  function midiPerformance(input) {
    const map = [{ beat: 0, bpm: input.tempos ? 120 : input.bpm, sec: 0 }];
    for (const { beat, bpm } of input.tempos || []) {
      const prev = map.at(-1);
      map.push({ beat, bpm, sec: prev.sec + (beat - prev.beat) * 60 / prev.bpm });
    }
    function seconds(beat) {
      let i = 0, end = map.length;
      while (i + 1 < end) {
        const mid = (i + end) >> 1;
        if (map[mid].beat <= beat) i = mid;
        else end = mid;
      }
      return map[i].sec + (beat - map[i].beat) * 60 / map[i].bpm;
    }
    const notes = input.notes.map(n => {
      const start = seconds(n.start);
      return { ...n, part: 'original', start, dur: seconds(n.start + n.dur) - start };
    }).sort((a, b) => a.start - b.start);
    const controls = (input.controls || []).map(c => ({ ...c, time: seconds(c.beat), original: true }));
    return { name: input.name, bpm: 60, total: JZ.endOf(notes), notes, controls, tracks: input.tracks };
  }

  // 가상악기만 바꾼 경우 파일은 한 바이트도 바꾸지 않는다.
  // 악기 변경 시에도 이벤트의 절대 위치, 채널, 다른 트랙의 프로그램은 보존한다.
  function exportSourceMidi(bytes, tracks, voices) {
    const patches = new Map();
    tracks.forEach((t, i) => {
      const p = voices[i]?.program;
      if (p != null) patches.set(t.fileTrack * 16 + t.channel, p);
    });
    if (!patches.size) return bytes;
    const file = MidiFile.parseMidi(bytes);
    const original = new Uint8Array(16), current = new Uint8Array(16);
    const insert = new Map();
    for (const { event: e, index } of eventsOf(file)) {
      const ch = e.channel;
      const patch = patches.get(index * 16 + ch);
      if (e.type === 'programChange') {
        original[ch] = e.programNumber;
        current[ch] = e.programNumber = patch ?? original[ch];
      } else if (e.type === 'noteOn') {
        const p = patch ?? original[ch];
        if (current[ch] === p) continue;
        current[ch] = p;
        insert.set(e, { type: 'programChange', channel: ch, programNumber: p, deltaTime: e.deltaTime });
        e.deltaTime = 0;
      }
    }
    file.tracks = file.tracks.map(track => track.flatMap(e => insert.has(e) ? [insert.get(e), e] : [e]));
    return Uint8Array.from(MidiFile.writeMidi(file, { running: false }));
  }

  // 구간을 복제하거나 도중부터 연주할 때 그 직전까지 적용된 설정으로 시작한다.
  function controlWindow(controls, from, to, at) {
    const defaults = { 7: 100, 10: 64, 11: 127, 64: 0, 91: 40, 93: 0 };
    const initial = new Map(), events = [];
    for (const { channel, cc, value, beat } of controls) {
      const key = channel * 128 + cc;
      if (beat <= from) initial.set(key, { channel, cc, value, beat: at });
      else {
        if (!initial.has(key)) initial.set(key, { channel, cc, value: defaults[cc], beat: at });
        if (beat < to) events.push({ channel, cc, value, beat: at + beat - from });
      }
    }
    return [...initial.values(), ...events];
  }

  Object.assign(JZ, { importMidi, midiPerformance, exportSourceMidi, controlWindow });
})(typeof window !== 'undefined' ? window : globalThis);
