// 음악 이론 기본 도구: 음이름, 재즈 코드 타입, 스케일, 조성 판별, 시드 난수.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const mod12 = (n) => ((n % 12) + 12) % 12;

  // 재즈 코드 타입.
  //  tones: 코드톤 (근음 기준 반음 간격)
  //  ok: 멜로디가 머물러도 어울리는 음 (코드톤 + 텐션)
  //  scale: 워킹베이스·즉흥 라인에 쓰는 스케일
  //  voicings: 근음 없는 왼손 보이싱 (A형, B형)
  const TYPES = {
    maj7:  { sym: 'maj7',   family: 'maj',  tones: [0, 4, 7, 11], ok: [0, 2, 4, 6, 7, 9, 11], scale: [0, 2, 4, 5, 7, 9, 11], voicings: [[4, 7, 11, 14], [-1, 2, 4, 7]] },
    maj9:  { sym: 'maj9',   family: 'maj',  tones: [0, 4, 7, 11], ok: [0, 2, 4, 6, 7, 9, 11], scale: [0, 2, 4, 5, 7, 9, 11], voicings: [[4, 7, 11, 14], [-1, 2, 4, 7]] },
    add9:  { sym: 'add9',   family: 'maj',  tones: [0, 4, 7],     ok: [0, 2, 4, 6, 7, 9, 11], scale: [0, 2, 4, 5, 7, 9, 11], voicings: [[2, 4, 7, 12], [-5, 2, 4, 7]] },
    '69':  { sym: '6/9',    family: 'maj',  tones: [0, 4, 7, 9],  ok: [0, 2, 4, 6, 7, 9, 11], scale: [0, 2, 4, 5, 7, 9, 11], voicings: [[4, 7, 9, 14], [-3, 2, 4, 7]] },
    m7:    { sym: 'm7',     family: 'min',  tones: [0, 3, 7, 10], ok: [0, 2, 3, 5, 7, 9, 10], scale: [0, 2, 3, 5, 7, 9, 10], voicings: [[3, 7, 10, 14], [-2, 2, 3, 7]] },
    m9:    { sym: 'm9',     family: 'min',  tones: [0, 3, 7, 10], ok: [0, 2, 3, 5, 7, 9, 10], scale: [0, 2, 3, 5, 7, 9, 10], voicings: [[3, 7, 10, 14], [-2, 2, 3, 7]] },
    m11:   { sym: 'm11',    family: 'min',  tones: [0, 3, 7, 10], ok: [0, 2, 3, 5, 7, 9, 10], scale: [0, 2, 3, 5, 7, 9, 10], voicings: [[3, 5, 10, 14], [-2, 2, 3, 5]] },
    m6:    { sym: 'm6',     family: 'min',  tones: [0, 3, 7, 9],  ok: [0, 2, 3, 5, 7, 9, 11], scale: [0, 2, 3, 5, 7, 9, 11], voicings: [[3, 7, 9, 14], [-3, 2, 3, 7]] },
    dom7:  { sym: '7',      family: 'dom',  tones: [0, 4, 7, 10], ok: [0, 2, 4, 6, 7, 9, 10], scale: [0, 2, 4, 5, 7, 9, 10], voicings: [[4, 7, 10, 14], [-2, 2, 4, 7]] },
    dom9:  { sym: '9',      family: 'dom',  tones: [0, 4, 7, 10], ok: [0, 2, 4, 6, 7, 9, 10], scale: [0, 2, 4, 5, 7, 9, 10], voicings: [[4, 7, 10, 14], [-2, 2, 4, 7]] },
    dom13: { sym: '13',     family: 'dom',  tones: [0, 4, 7, 10], ok: [0, 2, 4, 6, 7, 9, 10], scale: [0, 2, 4, 5, 7, 9, 10], voicings: [[4, 9, 10, 14], [-2, 2, 4, 9]] },
    dom7b9:{ sym: '7(b9)',  family: 'dom',  tones: [0, 4, 7, 10], ok: [0, 1, 3, 4, 7, 8, 10], scale: [0, 1, 4, 5, 7, 8, 10], voicings: [[4, 7, 10, 13], [-2, 1, 4, 7]] },
    alt:   { sym: '7alt',   family: 'dom',  tones: [0, 4, 10],    ok: [0, 1, 3, 4, 6, 8, 10], scale: [0, 1, 3, 4, 6, 8, 10], voicings: [[4, 8, 10, 15], [-2, 4, 8, 15]] },
    sub7:  { sym: '7(#11)', family: 'dom',  tones: [0, 4, 7, 10], ok: [0, 2, 4, 6, 7, 9, 10], scale: [0, 2, 4, 6, 7, 9, 10], voicings: [[4, 6, 10, 14], [-2, 2, 4, 6]] },
    sus:   { sym: '9sus4',  family: 'dom',  tones: [0, 5, 7, 10], ok: [0, 2, 5, 7, 9, 10],    scale: [0, 2, 4, 5, 7, 9, 10], voicings: [[5, 7, 10, 14], [-2, 2, 5, 7]] },
    m7b5:  { sym: 'm7(b5)', family: 'hdim', tones: [0, 3, 6, 10], ok: [0, 2, 3, 5, 6, 8, 10], scale: [0, 1, 3, 5, 6, 8, 10], voicings: [[3, 6, 10, 17], [-6, -2, 3, 5]] },
    dim7:  { sym: 'dim7',   family: 'dim',  tones: [0, 3, 6, 9],  ok: [0, 2, 3, 5, 6, 8, 9, 11], scale: [0, 2, 3, 5, 6, 8, 9, 11], voicings: [[3, 6, 9, 12], [-3, 0, 3, 6]] },
  };

  // 분석 단계에서 쓰는 기본 3·4화음
  const BASE = {
    maj:  [0, 4, 7],
    min:  [0, 3, 7],
    dom:  [0, 4, 7, 10],
    dim:  [0, 3, 6],
    hdim: [0, 3, 6, 10],
  };

  // Krumhansl-Kessler 조성 프로파일
  const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  function correlate(a, b) {
    const n = a.length;
    const ma = a.reduce((s, x) => s + x, 0) / n;
    const mb = b.reduce((s, x) => s + x, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) {
      num += (a[i] - ma) * (b[i] - mb);
      da += (a[i] - ma) ** 2;
      db += (b[i] - mb) ** 2;
    }
    return da && db ? num / Math.sqrt(da * db) : 0;
  }

  function detectKey(notes) {
    const hist = new Array(12).fill(0);
    for (const n of notes) hist[mod12(n.pitch)] += n.dur;
    let best = { tonic: 0, mode: 'major', score: -Infinity };
    for (let t = 0; t < 12; t++) {
      const rot = hist.map((_, i) => hist[mod12(i + t)]);
      const sMaj = correlate(rot, KK_MAJOR);
      const sMin = correlate(rot, KK_MINOR);
      if (sMaj > best.score) best = { tonic: t, mode: 'major', score: sMaj };
      if (sMin > best.score) best = { tonic: t, mode: 'minor', score: sMin };
    }
    return best;
  }

  // 조표 없는 조(C장조·A단조)에서 리드시트가 흔히 쓰는 표기
  const NEUTRAL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

  function usesFlats(key) {
    const majorTonic = key.mode === 'major' ? key.tonic : mod12(key.tonic + 3);
    return ![7, 2, 9, 4, 11, 6].includes(majorTonic);
  }

  // 조에 맞는 음이름 표 (샵 조는 샵, 플랫 조는 플랫, C장조·A단조는 관습 표기)
  function spelling(key) {
    const majorTonic = key.mode === 'major' ? key.tonic : mod12(key.tonic + 3);
    if (majorTonic === 0) return NEUTRAL;
    return usesFlats(key) ? FLAT : SHARP;
  }

  function noteName(pc, names) {
    const table = Array.isArray(names) ? names : names ? FLAT : SHARP;
    return table[mod12(pc)];
  }

  function keyName(key) {
    return noteName(key.tonic, spelling(key)) + (key.mode === 'major' ? ' 장조' : ' 단조');
  }

  function chordSymbol(chord, names) {
    return noteName(chord.root, names) + TYPES[chord.type].sym;
  }

  // 시드 고정 난수 (mulberry32): 같은 시드면 같은 변주가 나온다
  function makeRng(seed) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const rng = {
      next,
      chance: (p) => next() < p,
      range: (lo, hi) => lo + next() * (hi - lo),
      int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
      pick: (arr) => arr[Math.floor(next() * arr.length)],
      weighted(items, weights) {
        const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
        if (total <= 0) return items[0];
        let r = next() * total;
        for (let i = 0; i < items.length; i++) {
          r -= Math.max(0, weights[i]);
          if (r <= 0) return items[i];
        }
        return items[items.length - 1];
      },
      gauss(sd) {
        const u = 1 - next(), v = next();
        return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
      },
    };
    return rng;
  }

  // 주어진 음높이 집합(pc 간격)에 속하는, target에 가장 가까운 음
  function nearestInSet(target, rootPc, intervals) {
    let best = null, bestD = Infinity;
    for (let p = target - 7; p <= target + 7; p++) {
      if (intervals.includes(mod12(p - rootPc))) {
        const d = Math.abs(p - target);
        if (d < bestD) { bestD = d; best = p; }
      }
    }
    return best;
  }

  // pc를 [lo, hi] 범위 안에서 ref에 가장 가까운 옥타브로
  function placeNear(pc, ref, lo, hi) {
    let best = null, bestD = Infinity;
    for (let p = lo; p <= hi; p++) {
      if (mod12(p) === mod12(pc)) {
        const d = Math.abs(p - ref);
        if (d < bestD) { bestD = d; best = p; }
      }
    }
    return best;
  }

  // 큰 MIDI 배열을 함수 인자로 펼치면 브라우저의 호출 스택 한도를 넘는다.
  const endOf = (notes) => notes.reduce((max, n) => Math.max(max, n.start + n.dur), 0);

  Object.assign(JZ, {
    endOf,
    TYPES, BASE, mod12, detectKey, usesFlats, spelling, noteName, keyName, chordSymbol,
    makeRng, nearestInSet, placeNear,
  });
})(typeof window !== 'undefined' ? window : globalThis);
