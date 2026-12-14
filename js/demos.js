// 내장 스탠더드의 기악용 리드 시트. 한 칸은 한 박, :숫자는 길이, r은 쉼표, ~는 앞 음의 이음줄.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});
  const pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const qualities = { '': 'maj', m: 'min', '7': 'dom', dim: 'dim', m7b5: 'hdim' };

  const flyA = `
    C5 B4:0.5 A4:1.5 G4 | F4:1.5 G4:0.5 A4 C5 | B4 A4:0.5 G4:1.5 F4 | E4:3 r |
    A4 G4:0.5 F4:1.5 E4 | D4:1.5 E4:0.5 F4 A4 | G#4 F4:0.5 E4:1.5 D4 | C4:2 r:0.5 D4:0.5 E4 |
    F4 A4:3 | ~ C5:1.5 B4:0.5 r | G4:3 r | r:1.5 C4:0.5 D4 E4`;
  const flyChanges = 'Am | Dm | G7 | C | F | Bm7b5 | E7 | Am A7 | Dm | G7 | C | C A7';
  const leavesA = `
    Bb4:4 | ~ C4 D4 Eb4 | A4:4 | ~ Bb3 C4 D4 |
    G4:4 | ~ A3 Bb3 C4 | F#4:2 D4:2`;
  const leavesChanges = 'Cm | F7 | Bb | Eb | Am7b5 | D7 | Gm | Gm';
  const riverA = `
    G4:3 | D5:2 C5 | B4 A4 G4 | F4 G4:2 |
    C4:3 | B4:2 A4 | G4 F4 G4 | C4:2 r`;
  const loveA = `
    C4:2 G4:2 | C5:3 r | D5 E5 F5 E5 | D5:3 r |
    G4:2 A4:2 | B4:1.5 C5:0.5 D5 E5 | F5 E5 D5:2 | C5:3 r`;
  const loveChanges = 'C Em | Am | F C | G7 | F G7 | Am F | Dm G7 | C';

  const songs = [
    {
      id: 'fly', name: 'Fly Me to the Moon', bpm: 124, meter: 4, tonic: 0,
      melody: `${flyA} |
        G4:4 | ~ B4:0.5 A4:0.5 G4 F4 | E4:3 r | r:4 |
        ${flyA} |
        G4:2.5 B4:0.5 A4 | G4:2 F4 E4 | D4:2 C4:2 | ~:3 r`,
      changes: `${flyChanges} | Dm | G7 | Em | Bm7b5 E7 |
                ${flyChanges} | Dm | G7 | G7 C | C`,
    },
    {
      id: 'leaves', name: 'Autumn Leaves', bpm: 138, meter: 4, tonic: 7, minor: true,
      melody: `
        r D4 Eb4 F4 | ${leavesA} | r D4 Eb4 F4 | ${leavesA} |
        r A4 Bb4 C5 | D5:4 | ~ D5:0.5 C5:0.5 Bb4 A4 | G4:4 | ~ C4 D4 Eb4 |
        A4:4 | ~ A4:0.5 G4:0.5 F4 Eb4 | D4:4 | ~ D4:0.5 Eb4:0.5 F4 G4 |
        A4:2 A4:2 | F#4:2 D4:2 | G4:3 F4 | E4:2 Eb4:2 |
        D4:2 Eb4 F4 | A4:2 F#4:2 | G4:4 | ~:3 r`,
      changes: `Gm | ${leavesChanges} | ${leavesChanges} |
        Am7b5 | D7 | Gm | Gm | Cm | F7 | Bb | Eb |
        Am7b5 | D7 | Gm C7 | Fm Bb7 | Eb | Am7b5 D7 | Gm | Gm`,
    },
    {
      id: 'river', name: 'Moon River', bpm: 102, meter: 3, tonic: 0,
      melody: `${riverA} |
        E4 G4:2 | C5:2 B4 | A4:3 | ~:2 r |
        F#4 A4:2 | C5:2 B4 | A4:2 G4 | F4 E4 D4 |
        ${riverA} |
        E4 G4:2 | C5:2 B4 | A4:2 G4 | F4 E4 D4 |
        E4:3 | G4:2 E4 | D4:3 | F4:2 D4 | C4:3 | ~:2 r`,
      changes: `C | Am | F | C | F | C | Dm | E7 |
        Am | C7 | F | Fm | D7 | D7 | Dm | G7 |
        C | Am | F | C | F | C | Dm | E7 |
        Am | C7 | F | Fm | C | Am | Dm | G7 | C | C`,
    },
    {
      id: 'love', name: "Can't Help Falling in Love", bpm: 76, meter: 4, tonic: 0,
      melody: `${loveA} | ${loveA} |
        E4 B4 E5 D#5 | B4:3 r | E4 B4 E5 D#5 | B4:3 r |
        E4 B4 E5 D#5 | B4:2 E5 E5 | F5:1.5 E5:0.5 D5:2 | ~:2 r:2 |
        ${loveA} |
        G4:2 A4:2 | B4:1.5 C5:0.5 D5 E5 | F5 E5 D5:2 | C5:4`,
      changes: `${loveChanges} | ${loveChanges} |
        Em | B7 | Em | B7 | Em | A7 | Dm | G7 |
        ${loveChanges} | F G7 | Am F | Dm G7 | C`,
    },
  ];

  const pitchClass = name => JZ.mod12(pc[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0));

  function melodyOf(song) {
    const notes = [];
    let t = 0;
    song.melody.split('|').forEach((bar, b) => {
      for (const token of bar.trim().split(/\s+/)) {
        const [name, length = '1'] = token.split(':');
        const dur = Number(length);
        if (name === '~') notes.at(-1).dur += dur;
        else if (name !== 'r') {
          const pitch = 12 * (Number(name.at(-1)) + 1) + pitchClass(name);
          const vel = (t % song.meter === 0 ? 0.78 : dur < 1 ? 0.53 : 0.66) + (pitch - 68) * 0.009;
          notes.push({ pitch, start: t, dur, vel, track: 0 });
        }
        t += dur;
      }
      if (t !== (b + 1) * song.meter) throw new Error(song.name + ' ' + (b + 1) + '마디 길이 오류');
    });
    return notes;
  }

  // 원곡과 편곡 모두 같은 진행을 쓴다. 내장곡도 잠금 없이 코드 편집과 리하모니를 할 수 있다.
  function chartOf(song) {
    const chords = [];
    song.changes.split('|').forEach((bar, b) => {
      const names = bar.trim().split(/\s+/);
      const dur = song.meter / names.length;
      names.forEach((name, i) => {
        const [, rootName, suffix] = /^([A-G][#b]?)(.*)$/.exec(name);
        chords.push({ start: b * song.meter + i * dur, dur, root: pitchClass(rootName), q: qualities[suffix] });
      });
    });
    return { chords, key: { tonic: song.tonic, mode: song.minor ? 'minor' : 'major' } };
  }

  function demoInput(id) {
    const s = songs.find(x => x.id === id) || songs[0];
    const notes = melodyOf(s);
    for (const { root, q, start, dur } of chartOf(s).chords) {
      notes.push({ pitch: 36 + root - (root > 7 ? 12 : 0), start, dur: dur * 0.88, vel: 0.5, track: 1 });
      // 3도와 7도를 가까운 음역에 배치해 낮은 음에서 뭉치지 않게 한다.
      const third = JZ.BASE[q][1];
      const seventh = q === 'maj' ? 11 : q === 'dim' ? 9 : 10;
      for (const iv of [third, seventh]) {
        notes.push({ pitch: 48 + (root + iv) % 12, start: start + 0.5, dur: dur - 0.5, vel: 0.38, track: 1 });
      }
    }
    return {
      demoId: s.id, name: s.name, bpm: s.bpm, timeSig: [s.meter, 4],
      notes, tracks: [{ name: 'Melody' }, { name: 'Piano' }],
    };
  }

  JZ.DEMOS = songs.map(({ id, name }) => ({ id, name }));
  JZ.demoInput = demoInput;
  JZ.demoChart = (id, bars, meter) => {
    const s = songs.find(x => x.id === id);
    if (s && s.meter === meter && s.changes.split('|').length === bars) return chartOf(s);
  };
})(typeof window !== 'undefined' ? window : globalThis);
