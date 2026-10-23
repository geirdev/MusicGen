// 바로 들어볼 수 있는 데모 곡 (모두 저작권이 만료된 곡).
// MIDI 파일과 똑같이 분석기를 거치도록, 멜로디와 블록 코드 반주를 음표로 만든다.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  function pitchOf(name) {
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
    if (!m) throw new Error('bad note ' + name);
    const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    return 12 * (Number(m[3]) + 1) + PC[m[1]] + acc;
  }

  function parseMelody(src) {
    const notes = [];
    let t = 0;
    for (const tok of src.split(/[\s|]+/).filter(Boolean)) {
      const [n, d] = tok.split(':');
      const dur = Number(d);
      if (n !== 'r') notes.push({ pitch: pitchOf(n), start: t, dur, vel: 0.75, track: 0 });
      t += dur;
    }
    return notes;
  }

  function parseChords(src, meter) {
    const notes = [];
    const QUAL = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], dim: [0, 3, 6] };
    src.split('|').forEach((bar, b) => {
      const names = bar.trim().split(/\s+/).filter(Boolean);
      const len = meter / names.length;
      names.forEach((nm, k) => {
        const m = /^([A-G][#b]?)(m|7|dim)?$/.exec(nm);
        const rootPc = (PC[m[1][0]] + (m[1][1] === '#' ? 1 : m[1][1] === 'b' ? -1 : 0) + 12) % 12;
        const start = b * meter + k * len;
        // 반주는 멜로디보다 아래에: 베이스 G1~G2, 화음 G#2~G3 근처
        const bass = 36 + rootPc - (rootPc > 7 ? 12 : 0);
        notes.push({ pitch: bass, start, dur: len, vel: 0.55, track: 1 });
        let r = 48 + rootPc;
        if (r > 55) r -= 12;
        for (const iv of QUAL[m[2] || '']) notes.push({ pitch: r + iv, start, dur: len, vel: 0.45, track: 1 });
      });
    });
    return notes;
  }

  const SONGS = [
    {
      id: 'twinkle',
      name: 'Twinkle Twinkle',
      bpm: 112,
      timeSig: [4, 4],
      melody: `C5:1 C5:1 G5:1 G5:1 | A5:1 A5:1 G5:2 | F5:1 F5:1 E5:1 E5:1 | D5:1 D5:1 C5:2 |
               G5:1 G5:1 F5:1 F5:1 | E5:1 E5:1 D5:2 | G5:1 G5:1 F5:1 F5:1 | E5:1 E5:1 D5:2 |
               C5:1 C5:1 G5:1 G5:1 | A5:1 A5:1 G5:2 | F5:1 F5:1 E5:1 E5:1 | D5:1 D5:1 C5:2`,
      chords: 'C | F C | F C | G C | C F | C G | C F | C G | C | F C | F C | G C',
    },
    {
      id: 'ode',
      name: 'Ode to Joy',
      bpm: 120,
      timeSig: [4, 4],
      melody: `E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | E5:1.5 D5:0.5 D5:2 |
               E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | D5:1.5 C5:0.5 C5:2 |
               D5:1 D5:1 E5:1 C5:1 | D5:1 E5:0.5 F5:0.5 E5:1 C5:1 | D5:1 E5:0.5 F5:0.5 E5:1 D5:1 | C5:1 D5:1 G4:2 |
               E5:1 E5:1 F5:1 G5:1 | G5:1 F5:1 E5:1 D5:1 | C5:1 C5:1 D5:1 E5:1 | D5:1.5 C5:0.5 C5:2`,
      chords: 'C | G | C | G | C | G | C | G C | G C | G C | G C | C G | C | G | C | G C',
    },
    {
      id: 'jacques',
      name: 'Frère Jacques',
      bpm: 132,
      timeSig: [4, 4],
      melody: `F4:1 G4:1 A4:1 F4:1 | F4:1 G4:1 A4:1 F4:1 | A4:1 Bb4:1 C5:2 | A4:1 Bb4:1 C5:2 |
               C5:0.5 D5:0.5 C5:0.5 Bb4:0.5 A4:1 F4:1 | C5:0.5 D5:0.5 C5:0.5 Bb4:0.5 A4:1 F4:1 | F4:1 C4:1 F4:2 | F4:1 C4:1 F4:2`,
      chords: 'F | F | F | F | F | F | F C | C F',
    },
    {
      id: 'greensleeves',
      name: 'Greensleeves',
      bpm: 132,
      timeSig: [3, 4],
      melody: `r:2 A4:1 | C5:2 D5:1 | E5:1.5 F5:0.5 E5:1 | D5:2 B4:1 | G4:1.5 A4:0.5 B4:1 | C5:2 A4:1 | A4:1.5 G#4:0.5 A4:1 | B4:2 G#4:1 | E4:2 A4:1 |
               C5:2 D5:1 | E5:1.5 F5:0.5 E5:1 | D5:2 B4:1 | G4:1.5 A4:0.5 B4:1 | C5:1.5 B4:0.5 A4:1 | G#4:1.5 F#4:0.5 G#4:1 | A4:3 | A4:3`,
      chords: 'Am | Am | C | G | Em | F | Am | E | Am | Am | C | G | Em | Am | E | Am | Am',
    },
  ];

  function demoInput(id) {
    const s = SONGS.find((x) => x.id === id) || SONGS[0];
    const meter = s.timeSig[0] * (4 / s.timeSig[1]);
    return {
      name: s.name,
      bpm: s.bpm,
      timeSig: s.timeSig,
      notes: [...parseMelody(s.melody), ...parseChords(s.chords, meter)],
      tracks: [{ name: 'Melody' }, { name: 'Piano' }],
    };
  }

  JZ.DEMOS = SONGS.map(({ id, name }) => ({ id, name }));
  JZ.demoInput = demoInput;
})(typeof window !== 'undefined' ? window : globalThis);
