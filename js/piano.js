// 피아노 솔로 편곡: 곡 모델 → 두 손으로 치는 피아노 독주곡.
// 오른손('melody')은 멜로디와 그 아래 화음, 왼손('comp')은 베이스와 반주 무늬.
// 장르마다 왼손 무늬, 오른손 화음 쌓기, 꾸밈, 스윙이 다르다. arrange.js의 내부 도구(JZ.ARR)를 쓴다.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});
  const { TYPES, mod12, makeRng, placeNear, spelling, chordSymbol } = JZ;

  const EPS = 1e-6;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const isInt = (t) => Math.abs(t - Math.round(t)) < 1e-3;
  const fam = (type) => TYPES[type].family;
  const RH_MIN = 57; // 오른손 화음음은 A3 아래로 내려가지 않는다 (왼손 자리)

  // 팝·클래식은 재즈 7화음 대신 3화음으로 시작한다. 공용 코드표에 없으면 더한다.
  const TRIADS = {
    maj: { sym: '', family: 'maj', tones: [0, 4, 7], ok: [0, 2, 4, 7, 9, 11], scale: [0, 2, 4, 5, 7, 9, 11], voicings: [[4, 7, 12], [7, 12, 16]] },
    min: { sym: 'm', family: 'min', tones: [0, 3, 7], ok: [0, 2, 3, 5, 7, 10], scale: [0, 2, 3, 5, 7, 8, 10], voicings: [[3, 7, 12], [7, 12, 15]] },
    dim: { sym: 'dim', family: 'dim', tones: [0, 3, 6], ok: [0, 2, 3, 5, 6, 8, 9, 11], scale: [0, 2, 3, 5, 6, 8, 9, 11], voicings: [[3, 6, 12], [6, 12, 15]] },
  };
  for (const [k, v] of Object.entries(TRIADS)) if (!TYPES[k]) TYPES[k] = v;
  const TRIAD_OF = { maj: 'maj', min: 'min', dom: 'dom7', dim: 'dim', hdim: 'm7b5' };

  const ORN = { antic: 0.15, antUnit: 0.5, delay: 0.1, enclose: 0.05, approach: 0.1, blue: 0, fill: 0.25, fillUnit: 0.5, turn: 0.03, respond: 0.15, staccato: 0, penta: false };
  const orn = (o) => ({ ...ORN, ...o });

  // ---------- 장르 ----------
  // voice: 오른손 화음 쌓기 (strong 강박 음, long 긴 음, other 나머지; third6 3·6도, octave 옥타브, octave3 옥타브+안쪽 화음, block 3음 블록, block2 2음)
  // lh: 왼손 무늬, rhIntro: 인트로 오른손, fills: 멜로디 쉼표 채우기, richer: 변주 때 화성을 한 단계 진하게
  const GENRES = {
    popballad: {
      name: '팝 발라드', blurb: '흐르는 분산화음', tempo: [60, 92], swing: 0, feel: 0.5, harmony: 'tension', form: 'solo',
      palette: { sleeve: '#4A2335', deep: '#331623', accent: '#F4B8A0', bass: '#9FD8CB' },
      triads: true, intro: 'vamp', lh: 'popballad', rhIntro: 'arp', fills: 'arp', richer: true,
      color: { maj: [['add9', 'maj7', '69'], [0.45, 0.3, 0.25]], min: [['m7', 'm9'], [0.6, 0.4]], tonicMin: [['m9', 'm7'], [0.5, 0.5]], domRes: [['sus', 'dom9'], [0.5, 0.5]], dom: [['sus', 'dom9'], [0.5, 0.5]] },
      orn: orn({}),
      voice: { head: { strong: 'third6', long: 'third6', p: 0.7 }, vary: { strong: 'octave', long: 'octave3', p: 0.9 } },
    },
    newage: {
      name: '뉴에이지', blurb: '넓게 펼친 아르페지오', tempo: [64, 96], swing: 0, feel: 0.5, harmony: 'tension', form: 'head',
      palette: { sleeve: '#1D3B3A', deep: '#122826', accent: '#D8C9F2', bass: '#F2C38A' },
      triads: true, intro: 'vamp', lh: 'newage', rhIntro: 'arp', fills: 'arp', richer: true, ending: 'bell',
      color: { maj: [['add9', 'maj9', '69'], [0.5, 0.3, 0.2]], min: [['m9', 'm7'], [0.5, 0.5]], tonicMin: [['m9'], [1]], domRes: [['sus', 'dom9'], [0.6, 0.4]], dom: [['sus'], [1]] },
      orn: orn({ antic: 0.08, delay: 0.08, enclose: 0, approach: 0.05, fill: 0.15, turn: 0, respond: 0.1 }),
      voice: { head: { long: 'octave', p: 0.45 }, vary: { strong: 'octave', long: 'octave3', p: 0.7, up: 12 } },
    },
    classical: {
      name: '클래식', blurb: '알베르티 베이스', tempo: [72, 120], swing: 0, feel: 0.5, harmony: 'basic', form: 'head',
      palette: { sleeve: '#3B2F1E', deep: '#281F13', accent: '#E6C97A', bass: '#B9C7F0' },
      triads: true, intro: 'vamp', lh: 'classical', rhIntro: 'broken', fills: null, richer: false, ending: 'cadenza', trills: true,
      color: { maj: [['maj7', 'add9'], [0.6, 0.4]], min: [['m7'], [1]], tonicMin: [['m6', 'm7'], [0.5, 0.5]], domRes: [['dom7', 'dom7b9'], [0.6, 0.4]], dom: [['dom7'], [1]] },
      orn: orn({ antic: 0.03, delay: 0.02, enclose: 0.12, approach: 0.12, fill: 0.3, fillUnit: 0.25, turn: 0.18, respond: 0.25 }),
      voice: { head: { long: 'third6', p: 0.35 }, vary: { strong: 'third6', long: 'third6', p: 0.75 } },
    },
    jazzballad: {
      name: '재즈 발라드', blurb: '빌 에반스풍 보이싱', tempo: [54, 80], swing: 0.35, feel: 0.5, harmony: 'tension', form: 'head',
      palette: { sleeve: '#1B2433', deep: '#111823', accent: '#9DB7F5', bass: '#F2A2A2' },
      intro: 'turnaround', lh: 'jazz', rhIntro: 'block', fills: null, richer: true,
      color: { maj: [['maj9', '69'], [0.6, 0.4]], min: [['m9', 'm11'], [0.6, 0.4]], domRes: [['dom13', 'dom7b9', 'alt'], [0.45, 0.35, 0.2]] },
      orn: orn({ antic: 0.25, delay: 0.15, enclose: 0.15, approach: 0.2, blue: 0.15, fill: 0.45, turn: 0.08, respond: 0.4 }),
      voice: { head: { strong: 'block', long: 'block', p: 0.8 }, vary: { strong: 'block', long: 'block', other: 'block2', p: 1 } },
    },
    swing: {
      name: '스윙', blurb: '셸 보이싱과 워킹 왼손', tempo: [110, 190], swing: 0.6, feel: 0.5, harmony: 'tension', form: 'solo',
      palette: { sleeve: '#1F2A55', deep: '#141C3B', accent: '#F2C14E', bass: '#F48C7F' },
      intro: 'turnaround', lh: 'swing', rhIntro: 'stab', fills: 'line', richer: true,
      color: { maj: [['69', 'maj9', 'maj7'], [0.4, 0.35, 0.25]], min: [['m9', 'm7'], [0.5, 0.5]], domRes: [['dom13', 'dom9', 'dom7b9'], [0.45, 0.35, 0.2]], dom: [['dom9', 'dom13'], [0.5, 0.5]] },
      orn: orn({ antic: 0.35, delay: 0.1, enclose: 0.18, approach: 0.28, blue: 0.3, fill: 0.5, turn: 0.07, respond: 0.45 }),
      voice: { head: { strong: 'third6', long: 'block2', p: 0.6 }, vary: { strong: 'block', long: 'block', other: 'block2', p: 0.9 } },
    },
    stride: {
      name: '스트라이드', blurb: '쿵짝 왼손, 스윙', tempo: [120, 200], swing: 0.6, feel: 0.5, harmony: 'tension', form: 'solo',
      palette: { sleeve: '#3D3A16', deep: '#2A2810', accent: '#F7A84A', bass: '#9ED0F0' },
      intro: 'turnaround', lh: 'stride', rhIntro: 'stab', fills: 'stab', richer: true,
      color: { maj: [['69', 'maj7'], [0.6, 0.4]], min: [['m6', 'm7'], [0.5, 0.5]], tonicMin: [['m6'], [1]], domRes: [['dom9', 'dom7'], [0.5, 0.5]], dom: [['dom9', 'dom7'], [0.5, 0.5]] },
      orn: orn({ antic: 0.3, delay: 0.05, enclose: 0.12, approach: 0.25, blue: 0.3, fill: 0.35, turn: 0.06, respond: 0.3 }),
      voice: { head: { strong: 'octave', long: 'octave3', p: 0.8 }, vary: { strong: 'octave3', long: 'block', p: 1 } },
    },
    bossa: {
      name: '보사노바', blurb: '곧은 8분, 기타 같은 왼손', tempo: [118, 150], swing: 0, feel: 0.5, harmony: 'tension', form: 'head',
      palette: { sleeve: '#123F4F', deep: '#0B2C38', accent: '#FF9C7A', bass: '#CDE8A0' },
      intro: 'vamp', lh: 'bossa', rhIntro: null, fills: null, richer: true,
      color: { maj: [['maj7', '69', 'maj9'], [0.4, 0.3, 0.3]], min: [['m7', 'm9'], [0.5, 0.5]], domRes: [['dom13', 'dom9'], [0.6, 0.4]], dom: [['dom13', 'dom9'], [0.5, 0.5]] },
      orn: orn({ antic: 0.45, delay: 0.05, enclose: 0.04, approach: 0.08, fill: 0.2, turn: 0, respond: 0.2 }),
      voice: { head: { long: 'third6', p: 0.4 }, vary: { strong: 'third6', long: 'third6', p: 0.8 } },
    },
    rnb: {
      name: 'R&B', blurb: '네오소울 화음, 16분 런', tempo: [66, 96], halfTime: true, swing: 0.15, feel: 0.25, harmony: 'tension', form: 'solo',
      palette: { sleeve: '#3A1C2C', deep: '#27111D', accent: '#C9A7F2', bass: '#F2C38A' },
      intro: 'vamp', lh: 'rnb', rhIntro: 'arp', fills: 'riff', richer: true, ending: 'bell',
      color: { maj: [['maj9', 'add9', '69'], [0.5, 0.25, 0.25]], min: [['m9', 'm11'], [0.5, 0.5]], tonicMin: [['m9', 'm11'], [0.6, 0.4]], domRes: [['sus', 'dom13', 'dom9'], [0.45, 0.35, 0.2]], dom: [['sus', 'dom13'], [0.5, 0.5]] },
      orn: orn({ antic: 0.4, antUnit: 0.25, delay: 0.08, enclose: 0.06, approach: 0.12, blue: 0.45, fill: 0.55, fillUnit: 0.25, turn: 0.1, respond: 0.4, penta: true }),
      voice: { head: { strong: 'third6', long: 'block2', p: 0.65 }, vary: { strong: 'block2', long: 'block', p: 0.85 } },
    },
    boogie: {
      name: '부기우기', blurb: '굴러가는 블루스 베이스', tempo: [120, 180], swing: 0.65, feel: 0.5, harmony: 'basic', form: 'solo',
      palette: { sleeve: '#1E1B2E', deep: '#13111F', accent: '#F25F5C', bass: '#F4D35E' },
      intro: 'turnaround', lh: 'boogie', rhIntro: 'stab', fills: 'stab', richer: false, dominant: true,
      color: { dom: [['dom9', 'dom7'], [0.5, 0.5]], domRes: [['dom9', 'dom7'], [0.5, 0.5]] },
      orn: orn({ antic: 0.35, delay: 0.05, enclose: 0.06, approach: 0.2, blue: 0.6, fill: 0.3, turn: 0.04, respond: 0.2, penta: true }),
      voice: { head: { strong: 'third6', long: 'third6', p: 0.7 }, vary: { strong: 'octave3', long: 'octave3', p: 0.9 } },
    },
  };

  // 자동 주법은 연주 스타일에 맞는 피아노 보이싱을 쓴다. 직접 고른 주법은 양손 배치와 장식만 바꾼다.
  const AUTO_TECHNIQUE = {
    plain: 'popballad', swing: 'swing', bebop: 'swing', ballad: 'jazzballad', bossa: 'bossa',
    rnb: 'rnb', lofi: 'rnb', funk: 'rnb', poprock: 'popballad', reggae: 'bossa',
  };

  // ---------- 화성 ----------

  function thirdOf(T) { return T.tones.includes(4) ? 4 : T.tones.includes(3) ? 3 : T.tones.includes(5) ? 5 : 4; }
  function fifthOf(T) { return T.tones.includes(7) ? 7 : T.tones.includes(6) ? 6 : T.tones.includes(8) ? 8 : 7; }
  function seventhOf(T) { return T.tones.find((i) => i >= 9) ?? null; }
  function has9(T) { return T.voicings.some((v) => v.some((i) => mod12(i) === 2)); }

  function toDominant(c, song) {
    const A = JZ.ARR;
    const f = fam(c.type);
    if (f === 'maj' && A.clash('dom7', c.root, A.melodyIn(song.melody, c.start, c.start + c.dur)) < 0.45) return { ...c, type: 'dom7' };
    if (f === 'min') return { ...c, type: 'm7' };
    if (f === 'dom' && c.type !== 'dom7b9') return { ...c, type: 'dom7' };
    return c;
  }

  function pianoChords(song, level, rng, G) {
    let chords;
    if (G.triads && level === 0) chords = song.chords.map((c) => ({ root: c.root, type: TRIAD_OF[c.q] || 'maj', start: c.start, dur: c.dur }));
    else chords = JZ.ARR.jazzify(song, level, rng, G);
    if (G.dominant) chords = chords.map((c) => toDominant(c, song));
    return JZ.applyOverrides(song, chords);
  }

  // 화음 구성음으로 쌓을 수 있는 자리 (lo~hi 안, size음, 앞 화음과 가깝게)
  function closeChord(ch, prev, lo, hi, size) {
    const T = TYPES[ch.type];
    let tones = T.tones;
    if (size === 3 && tones.length === 4) tones = tones.slice(1); // 7화음은 근음을 빼고 3·5·7
    const pcs = tones.map((i) => mod12(ch.root + i));
    const n = Math.min(size, pcs.length);
    let best = null, bestS = Infinity;
    for (let b = lo; b <= hi; b++) {
      if (!pcs.includes(mod12(b))) continue;
      const stack = [b];
      const used = new Set([mod12(b)]);
      let p = b;
      while (stack.length < n) {
        p++;
        if (p > hi) break;
        if (pcs.includes(mod12(p)) && !used.has(mod12(p))) {
          stack.push(p);
          used.add(mod12(p));
        }
      }
      if (stack.length < n) continue;
      let s = Math.abs((stack[0] + stack[stack.length - 1]) / 2 - (lo + hi) / 2) * 0.25;
      if (prev && prev.length === stack.length) for (let i = 0; i < n; i++) s += Math.abs(stack[i] - prev[i]) * 0.5;
      if (s < bestS) { bestS = s; best = stack; }
    }
    return best;
  }

  // 근음 없는 재즈 보이싱 (왼손 lo~hi 안)
  function rootless(ch, prev, lo, hi) {
    const T = TYPES[ch.type];
    let best = null, bestS = Infinity;
    for (const shape of T.voicings) {
      for (let r = lo - 24; r <= hi; r++) {
        if (mod12(r) !== ch.root) continue;
        const ps = shape.map((i) => r + i);
        if (ps[0] < lo || ps[ps.length - 1] > hi) continue;
        let s = Math.abs((ps[0] + ps[ps.length - 1]) / 2 - 57) * 0.3;
        if (prev && prev.length === ps.length) for (let i = 0; i < ps.length; i++) s += Math.abs(ps[i] - prev[i]) * 0.5;
        if (s < bestS) { bestS = s; best = ps; }
      }
    }
    return best || closeChord(ch, prev, Math.max(40, hi - 14), hi, 3) || closeChord(ch, null, 40, hi, 2);
  }

  // 근음 위에 7도(없으면 6도)와 10도만 얹는 셸. 낮은 음역에서 3도가 뭉개지지 않게 넓게 벌린다
  function shellVoicing(ch, bass, top) {
    const T = TYPES[ch.type];
    const sev = seventhOf(T) ?? (T.tones.includes(9) ? 9 : fifthOf(T));
    return [bass + sev, bass + 12 + thirdOf(T)].filter((q) => q > bass && q <= top).sort((a, b) => a - b);
  }

  // ---------- 오른손 ----------

  function third6(p, ch) {
    const T = TYPES[ch.type];
    for (const iv of [3, 4, 8, 9, 5]) {
      const q = p - iv;
      if (q >= RH_MIN && T.tones.includes(mod12(q - ch.root))) return [q];
    }
    for (const iv of [3, 4, 8, 9]) {
      const q = p - iv;
      if (q >= RH_MIN && T.ok.includes(mod12(q - ch.root))) return [q];
    }
    return [];
  }

  // 멜로디 바로 아래로 화음음을 촘촘히 (록트 핸즈)
  function blockUnder(p, ch, max) {
    const T = TYPES[ch.type];
    const ivs = new Set(T.tones);
    for (const v of T.voicings) for (const i of v) ivs.add(mod12(i));
    // 멜로디 바로 밑은 3도 이상 띄우고, 2도가 두 번 연달아 겹치지 않게
    const out = [];
    let last = p, lastGap = 3;
    for (let q = p - 3; q >= Math.max(RH_MIN, p - 11) && out.length < max; q--) {
      const gap = last - q;
      if (!ivs.has(mod12(q - ch.root)) || gap < 2 || (gap === 2 && lastGap === 2)) continue;
      if (mod12(q) === mod12(p)) continue;
      out.push(q);
      lastGap = gap;
      last = q;
    }
    return out;
  }

  function harmonyNotes(kind, p, ch) {
    if (kind === 'third6') return third6(p, ch);
    if (kind === 'octave') return p - 12 >= RH_MIN ? [p - 12] : third6(p, ch);
    if (kind === 'octave3') return p - 12 >= RH_MIN ? [p - 12, ...third6(p, ch)] : third6(p, ch);
    if (kind === 'block') return blockUnder(p, ch, 3);
    if (kind === 'block2') return blockUnder(p, ch, 2);
    return [];
  }

  function harmonize(mel, chordAt, spec, meter, rng) {
    const out = [];
    for (const n of mel) {
      out.push(n);
      if (n.tri || n.dur < 0.45) continue;
      const pos = ((n.start % meter) + meter) % meter;
      const strong = isInt(n.start) && (pos < EPS || (meter === 4 && Math.abs(pos - 2) < EPS));
      const kind = n.dur >= 1.5 ? spec.long || spec.strong : strong ? spec.strong : n.dur >= 0.5 ? spec.other : null;
      if (!kind || !rng.chance(spec.p ?? 1)) continue;
      // 당겨 친 음은 다음 박의 화음에 맞춘다
      const ch = chordAt(n.start + (isInt(n.start) ? 0.01 : 0.55));
      for (const q of harmonyNotes(kind, n.pitch, ch)) {
        out.push({ part: 'melody', pitch: q, start: n.start, dur: n.dur, vel: clamp(n.vel * 0.6, 0.3, 0.52), h: true });
      }
    }
    return out;
  }

  // 길게 끄는 음 앞머리에 트릴 (클래식)
  function addTrills(mel, chordAt, rng, prob) {
    const out = [];
    for (const n of mel) {
      if (n.dur >= 2 && isInt(n.start) && rng.chance(prob)) {
        const up = JZ.ARR.scaleStep(n.pitch, 1, chordAt(n.start));
        for (let k = 0; k < 8; k++) out.push({ part: 'melody', pitch: k % 2 ? n.pitch : up, start: n.start + k * 0.125, dur: 0.125, vel: n.vel - (k ? 0.12 : 0.02), tri: true });
        out.push({ ...n, start: n.start + 1, dur: n.dur - 1 });
      } else out.push(n);
    }
    return out;
  }

  function chordTonesIn(ch, lo, hi, with9) {
    const T = TYPES[ch.type];
    const ivs = new Set(T.tones);
    if (with9 && T.ok.includes(2)) ivs.add(2);
    const out = [];
    for (let p = lo; p <= hi; p++) if (ivs.has(mod12(p - ch.root))) out.push(p);
    return out;
  }

  // 멜로디가 쉬는 곳: 분산화음으로 흐르게(arp) 또는 짧은 화음 찌르기(stab)
  function gapFills(kind, mel, chordAt, rng, prob, from, to, range) {
    const out = [];
    const line = mel.filter((n) => n.start >= from - EPS && n.start < to - EPS && !n.h);
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      const g0 = a.start + a.dur, g1 = b.start;
      if (kind === 'arp' && g1 - g0 >= 2 && rng.chance(prob)) {
        const s = Math.ceil(g0 * 2 - EPS) / 2 + (rng.chance(0.5) ? 0.5 : 0);
        const n = Math.floor((g1 - 0.5 - s) / 0.5 + EPS);
        if (n < 2) continue;
        const ch = chordAt(s + 0.01);
        const tones = chordTonesIn(ch, Math.max(62, Math.min(a.pitch, b.pitch) - 9), Math.min(96, Math.max(a.pitch, b.pitch) + 2), true);
        if (tones.length < 2) continue;
        const down = rng.chance(0.35);
        for (let k = 0; k < n; k++) {
          const idx = down ? tones.length - 1 - (k % tones.length) : k % tones.length;
          out.push({ part: 'melody', pitch: tones[idx], start: s + k * 0.5, dur: Math.min(1, g1 - (s + k * 0.5) - 0.05), vel: 0.42 - k * 0.01 });
        }
      } else if ((kind === 'line' || kind === 'riff') && g1 - g0 >= 1.5 && rng.chance(prob)) {
        // 다음 멜로디 음으로 이어지는 라인. riff는 R&B식 16분 펜타토닉, 길어도 두 박까지만
        const unit = kind === 'riff' ? 0.25 : 0.5;
        const e = g1;
        const s = Math.max(Math.ceil((g0 + 0.25) * 2 - EPS) / 2, e - (kind === 'riff' ? 2 : 3));
        if (e - s < (kind === 'riff' ? 0.75 : 1)) continue;
        const line = JZ.ARR.line(s, e, a.pitch, b.pitch, chordAt, range, rng, 0.44, unit, kind === 'riff' ? range.penta : null);
        for (const n of line) out.push({ ...n, vel: Math.min(n.vel, 0.5) });
      } else if (kind === 'stab' && g1 - g0 >= 1.5 && rng.chance(prob)) {
        let t = Math.ceil((g0 + 0.25) * 2 - EPS) / 2;
        if (isInt(t)) t += 0.5;
        for (let k = 0; k < 2 && t < g1 - 0.4; k++, t += 1) {
          const ch = chordAt(t + 0.01);
          const top = chordTonesIn(ch, 70, 79, false)[0];
          if (top == null) continue;
          for (const q of [top, ...blockUnder(top, ch, 2)]) out.push({ part: 'melody', pitch: q, start: t, dur: 0.3, vel: 0.42, h: true });
        }
      }
    }
    return out;
  }

  // 인트로의 오른손
  function introRH(kind, segs, rng) {
    const out = [];
    const add = (pitch, start, dur, vel, h = true) => out.push({ part: 'melody', pitch, start, dur, vel, h });
    for (const { ch, t0, len } of segs) {
      if (kind === 'arp' || kind === 'broken') {
        // arp: 높은 음역에서 맴도는 분산화음 무늬, broken: 오르내리는 펼침화음 (클래식)
        const tones = chordTonesIn(ch, kind === 'arp' ? 67 : 64, kind === 'arp' ? 86 : 84, false);
        if (tones.length < 3) continue;
        const n = Math.round(len / 0.5);
        const span = Math.min(tones.length, kind === 'arp' ? 4 : 6);
        for (let k = 0; k < n; k++) {
          let idx;
          if (kind === 'arp') idx = [0, 1, 2, 1, 3, 2, 1, 2][k % 8] % span;
          else {
            const cyc = 2 * (span - 1);
            const m = k % cyc;
            idx = m < span ? m : cyc - m;
          }
          add(tones[idx], t0 + k * 0.5, kind === 'arp' ? 0.9 : 0.5, 0.38);
        }
      } else if (kind === 'block') {
        const top = chordTonesIn(ch, 72, 79, true).pop();
        if (top == null) continue;
        for (const q of [top, ...blockUnder(top, ch, 3)]) add(q, t0, len - 0.1, 0.36);
      } else if (kind === 'stab') {
        for (const x of [0.5, 2.5].filter((v) => v < len)) {
          const top = chordTonesIn(ch, 70, 79, false)[0];
          if (top == null) continue;
          for (const q of [top, ...blockUnder(top, ch, 2)]) add(q, t0 + x, 0.3, 0.4);
        }
      }
    }
    return out;
  }

  // ---------- 왼손 ----------

  function leftHand(G, timeline, chordAt, meter, finalHit, lhTop, rng) {
    const out = [];
    let prevBass = 40, prevChord = null;
    const add = (pitch, start, dur, vel) => {
      if (start >= finalHit - EPS || pitch < 24) return;
      out.push({ part: 'comp', pitch, start, dur: Math.max(0.05, Math.min(dur, finalHit - start - 0.02)), vel: clamp(vel + rng.range(-0.03, 0.03), 0.15, 0.9) });
    };
    const bassOf = (pc, lo, hi) => {
      prevBass = placeNear(pc, prevBass, lo, hi);
      return prevBass;
    };
    // 반주 음이 오른손보다 높아지면 옥타브를 내리고, 그래도 안 되면 뺀다
    const fit = (p, bass, top) => {
      while (p > top && p - 12 > bass) p -= 12;
      return p > top ? null : p;
    };
    const broken = (seg, offs, lo, hi, cap) => {
      const { ch, t0, len } = seg;
      const bass = bassOf(ch.root, lo, hi);
      const top = lhTop(t0, t0 + len);
      const n = Math.max(1, Math.round(len / 0.5));
      for (let k = 0; k < n; k++) {
        const t = t0 + k * 0.5;
        const p = k === 0 ? bass : fit(bass + offs[k % offs.length], bass, top);
        if (p == null) continue;
        // 페달을 밟은 듯 조금씩 겹쳐 울린다
        add(p, t, k === 0 ? Math.min(len, 2) - 0.05 : Math.min(cap, t0 + len - t) - 0.03, k === 0 ? 0.5 : 0.36 - (k % 2) * 0.03);
      }
    };

    const PATTERNS = {
      // 왼손 하나로 저음과 컴핑을 번갈아 친다. 합주와 같은 엇박·당김음과 음 길이를 쓴다.
      groove({ ch, t0, len }) {
        const spec = JZ.STYLE_PATTERNS.COMP[G.comp];
        const patterns = len >= 4 ? spec.full4 : len >= 3 ? spec.full3 : spec.half4;
        const { hits } = JZ.ARR.pickPattern(patterns, null, rng);
        const bass = bassOf(ch.root, 36, 47);
        const top = lhTop(t0, t0 + len);
        const chord = closeChord(ch, prevChord, 46, top, 3) || closeChord(ch, null, 42, top, 2);
        const off = hits.filter(([x]) => x > 0 && x < len);
        // 길게 누르는 로파이 화음은 저음에 이어 16분음표 뒷박에 놓는다.
        if (!off.length && len > 1) off.push([0.75, len - 0.8]);
        add(bass, t0, Math.min(len, off[0]?.[0] ?? len) - 0.05, 0.48);
        if (!chord) return;
        prevChord = chord;
        for (const [x, d] of off) {
          const dur = Math.min(d, len - x - 0.03);
          if (x === 2) add(bass + fifthOf(TYPES[ch.type]), t0 + x, dur, 0.41);
          else for (const p of chord) add(p, t0 + x, dur, spec.vel * 0.78);
        }
      },
      popballad(seg) {
        const T = TYPES[seg.ch.type];
        const t3 = thirdOf(T), t5 = fifthOf(T), t7 = seventhOf(T);
        // 근음–5도–옥타브–10도로 오르내리고, 9도·7도 색은 꼭대기에 살짝
        const color = has9(T) ? 14 : 12 + (t7 ?? t5);
        const offs = meter === 3 ? [0, t5, 12, 12 + t3, 12, t5] : [0, t5, 12, 12 + t3, color, 12 + t3, 12, t5];
        broken(seg, offs, 33, 45, 1.25);
      },
      newage(seg) {
        const T = TYPES[seg.ch.type];
        const f = fam(seg.ch.type), t5 = fifthOf(T);
        let offs;
        if (f === 'min') offs = [0, 7, 12, 15, 19, 15, 12, 7];
        else if (f === 'dom' && seg.ch.type === 'sus') offs = [0, 7, 14, 17, 19, 17, 14, 7];
        else if (f === 'dom') offs = [0, 7, 12, 16, 22, 16, 12, 7];
        else if (f === 'dim' || f === 'hdim') offs = [0, t5, 12, 15, 12 + t5, 15, 12, t5];
        else offs = [0, 7, 14, 16, 19, 16, 14, 7];
        if (meter === 3) offs = [offs[0], offs[1], offs[2], offs[3], offs[2], offs[1]];
        broken(seg, offs, 31, 43, 1.5);
      },
      classical(seg) {
        const { ch, t0, len } = seg;
        const top = Math.min(62, lhTop(t0, t0 + len));
        if (meter === 3) {
          // 왈츠: 베이스 – 화음 – 화음
          add(bassOf(ch.root, 36, 47), t0, 0.95, 0.46);
          const c = closeChord(ch, prevChord, 50, Math.min(64, lhTop(t0, t0 + len)), 3);
          if (c) prevChord = c;
          for (let b = 1; b < len - EPS; b++) if (c) for (const p of c) add(p, t0 + b, 0.7, 0.34);
          return;
        }
        const tri = closeChord(ch, prevChord, 48, top, 3);
        if (!tri) return;
        prevChord = tri;
        if (seg.first) add(bassOf(ch.root, 33, 45), t0, len - 0.1, 0.4);
        // 알베르티: 낮은 음 – 높은 음 – 가운데 – 높은 음
        const seq = [tri[0], tri[2], tri[1], tri[2]];
        const n = Math.round(len / 0.5);
        for (let k = 0; k < n; k++) add(seq[k % 4], t0 + k * 0.5, 0.45, k % 4 === 0 ? 0.42 : 0.33);
      },
      jazz(seg) {
        const { ch, t0, len } = seg;
        const bass = bassOf(ch.root, 36, 47);
        add(bass, t0, Math.min(len, 4) - 0.1, 0.48);
        const v = rootless(ch, prevChord, 48, lhTop(t0, t0 + len));
        if (!v) return;
        prevChord = v;
        // 베이스와 보이싱이 10도보다 벌어지면 한 손으로 못 짚으니 보이싱을 8분음표 늦게 (빌 에반스식)
        const wide = v[v.length - 1] - bass > 16;
        const at = len >= 1 && (wide || (len >= 2 && rng.chance(0.3))) ? t0 + 0.5 : t0;
        for (const p of v) add(p, at, t0 + len - at - 0.15, 0.36);
        if (len >= 4 && rng.chance(0.3)) for (const p of v) add(p, t0 + 2.5, 1.3, 0.3);
      },
      stride(seg) {
        const { ch, t0, len } = seg;
        const T = TYPES[ch.type];
        let oomCount = 0;
        for (let b = 0; b < len - EPS; b += 1) {
          const t = t0 + b;
          const beat = Math.round(((t % meter) + meter) % meter);
          const oom = meter === 4 ? beat === 0 || beat === 2 : beat === 0;
          if (oom) {
            // 쿵: 근음, 두 번째는 5도 (가끔 10도를 얹는다)
            const pc = oomCount++ % 2 ? mod12(ch.root + fifthOf(T)) : ch.root;
            const p = bassOf(pc, 31, 45);
            add(p, t, 0.9, 0.5);
            const tenth = p + 12 + thirdOf(T);
            if (pc === ch.root && p >= 36 && tenth <= Math.min(57, lhTop(t, t + 1)) && rng.chance(0.35)) add(tenth, t, 0.9, 0.36);
          } else {
            // 짝: 가운데 음역 화음
            const c = closeChord(ch, prevChord, 52, Math.min(66, lhTop(t, t + 1)), T.tones.length >= 4 ? 4 : 3) || closeChord(ch, prevChord, 50, Math.min(66, lhTop(t, t + 1)), 3);
            if (!c) continue;
            prevChord = c;
            for (const p of c) add(p, t, 0.55, 0.36);
          }
        }
      },
      bossa(seg) {
        const { ch, t0, len } = seg;
        const T = TYPES[ch.type];
        const root = bassOf(ch.root, 33, 45);
        const fifth = root + 7 <= 47 ? root + 7 : root - 5;
        const top = Math.min(64, lhTop(t0, t0 + len));
        const chord = closeChord(ch, prevChord, 50, top, 3);
        if (chord) prevChord = chord;
        const A = seg.bar % 2 === 0;
        const plan = len >= 4
          ? A ? [['b', 0, root, 1.4], ['c', 1.5, 0, 0.4], ['b', 2, fifth, 1.4], ['c', 3, 0, 0.45]] : [['b', 0, root, 1.4], ['c', 1, 0, 0.45], ['b', 2, fifth, 1.4], ['c', 2.5, 0, 0.95]]
          : len >= 3 ? [['b', 0, root, 1.4], ['c', 1.5, 0, 0.4], ['c', 2.5, 0, 0.45]]
          : len >= 2 ? [['b', 0, root, 1.4], ['c', 1, 0, 0.45]] : [['b', 0, root, 0.9]];
        for (const [kind, x, p, d] of plan) {
          if (kind === 'b') add(p, t0 + x, d, x === 0 ? 0.5 : 0.42);
          else if (chord) for (const q of chord) add(q, t0 + x, d, 0.34);
        }
        void T;
      },
      swing(seg) {
        const { ch, t0, len } = seg;
        if (G.bass === 'walk' || ch.kind === 'solo') {
          // 변주: 4분음표 워킹 베이스 (근음 → 음계로 걸어서 → 다음 근음에 반음으로 붙는다)
          const next = chordAt(t0 + len + EPS);
          const n = Math.max(1, Math.round(len));
          let p = bassOf(ch.root, 36, 50);
          const changes = next !== ch;
          const target = placeNear(changes ? next.root : mod12(ch.root + fifthOf(TYPES[ch.type])), p, 36, 52);
          let dir = target >= p ? 1 : -1;
          if (Math.abs(target - p) <= 2) dir = p < 44 ? 1 : -1;
          for (let k = 0; k < n; k++) {
            let q = p;
            if (k === n - 1 && n > 1) q = changes ? target + (p < target ? -1 : 1) : target;
            else if (k > 0) q = JZ.ARR.scaleStep(p, dir, ch);
            q = clamp(q, 33, 54);
            // 같은 음을 두 번 짚지 않게: 반대쪽에서 접근하거나 한 음 비켜 간다
            if (k > 0 && q === p) q = k === n - 1 && changes ? target + (p < target ? 1 : -1) : clamp(JZ.ARR.scaleStep(p, -dir, ch), 33, 54);
            add(q, t0 + k, 0.92, k === 0 ? 0.5 : 0.42);
            p = q;
          }
          prevBass = p;
          return;
        }
        // 테마: 근음을 길게 두고 7도·10도 셸을 찰스턴 리듬으로
        const bass = bassOf(ch.root, 36, 45);
        add(bass, t0, Math.min(len, 2) - 0.1, 0.48);
        const shell = shellVoicing(ch, bass, lhTop(t0, t0 + len));
        const plan = len >= 4 ? rng.pick([[0, 1.5], [0, 2.5], [0, 1.5, 3.5]]) : len >= 3 ? rng.pick([[0, 1.5], [0, 2]]) : [0];
        for (const x of plan) {
          if (x >= len - 0.2) continue;
          for (const q of shell) add(q, t0 + x, x === 0 ? Math.min(len, 1.4) - 0.1 : 0.4, x === 0 ? 0.36 : 0.32);
        }
      },
      rnb(seg) {
        const { ch, t0, len } = seg;
        // 1박: 옥타브 베이스를 페달처럼 길게
        const bass = bassOf(ch.root, 31, 43);
        const hold = Math.min(len, 2) - 0.05;
        add(bass, t0, hold, 0.5);
        if (bass + 12 <= 52) add(bass + 12, t0, hold, 0.34);
        // 근음 없는 풍성한 화음(maj9·m11·9sus4)을 16분 당김으로 (손을 옮길 시간이 있게 1박보다 뒤에)
        const v = rootless(ch, prevChord, 50, Math.min(65, lhTop(t0, t0 + len)));
        if (v) {
          prevChord = v;
          const plans = len >= 4
            ? [[[0.75, 1.1], [2.5, 1.4]], [[1.75, 2.1]], [[0.5, 1.2], [1.75, 0.6], [2.75, 1.1]], [[1, 1.4], [2.75, 1.1]]]
            : len >= 2 ? [[[0.75, len - 0.85]], [[0.5, len - 0.6]]] : [[[0.25, len - 0.3]]];
          for (const [x, d] of rng.pick(plans)) {
            if (x >= len - 0.15) continue;
            for (const q of v) add(q, t0 + x, Math.max(0.2, Math.min(d, len - x - 0.05)), 0.31);
          }
        }
        // 다음 코드 근음으로 16분 당겨 들어가는 베이스
        const next = chordAt(t0 + len + EPS);
        if (len >= 2 && next !== ch && rng.chance(0.45)) {
          const tgt = placeNear(next.root, bass, 31, 45);
          add(tgt + (bass < tgt ? -1 : 1), t0 + len - 0.25, 0.22, 0.32);
        }
      },
      boogie(seg) {
        const { ch, t0, len } = seg;
        const T = TYPES[ch.type];
        const t3 = fam(ch.type) === 'min' || fam(ch.type) === 'hdim' ? 3 : 4;
        const offs = [0, t3, 7, 9, 10, 9, 7, t3];
        const bass = bassOf(ch.root, 33, 43);
        const top = lhTop(t0, t0 + len);
        const n = Math.max(1, Math.round(len / 0.5));
        for (let k = 0; k < n; k++) {
          const p = fit(bass + offs[k % 8], bass, top);
          if (p != null) add(p, t0 + k * 0.5, 0.45, k % 2 ? 0.38 : 0.48);
        }
        void T;
      },
    };

    const pattern = PATTERNS[G.lh];
    for (let B = 0, bar = 0; B < finalHit - EPS; B += meter, bar++) {
      const inBar = timeline.filter((c) => c.start < B + meter - EPS && c.start + c.dur > B + EPS);
      const starts = inBar.map((c) => Math.max(c.start, B) - B);
      inBar.forEach((c, k) => {
        const t0 = B + starts[k];
        const t1 = k + 1 < inBar.length ? B + starts[k + 1] : B + meter;
        pattern({ ch: c, t0, len: t1 - t0, bar, first: Math.abs(t0 - c.start) < EPS });
      });
    }
    return { notes: out, lastBass: prevBass };
  }

  // ---------- 셈여림·리타르단도 ----------

  function dynamics(notes, sections, meter) {
    const sectionAt = (t) => {
      let s = sections[0];
      for (const x of sections) if (x.start <= t + EPS) s = x;
      return s;
    };
    const BASE = { intro: 0.88, head: 1, solo: 1.08, ending: 0.95 };
    for (const n of notes) {
      const s = sectionAt(n.start);
      const phrase = 8 * meter;
      const p = (((n.start - s.start) % phrase) + phrase) % phrase / phrase;
      // 여덟 마디 프레이즈마다 부풀었다 가라앉는다
      n.vel = clamp(n.vel * (BASE[s.kind] ?? 1) * (0.94 + 0.12 * Math.sin(Math.PI * p)), 0.1, 0.95);
    }
  }

  // 마지막 한 마디부터 점점 느려진다 (박 위치를 늘려서)
  function ritard(notes, chords, rStart, total, barBeats) {
    const L = Math.max(1, total - rStart);
    const warp = (t) => (t <= rStart ? t : rStart + (t - rStart) + (0.4 * (t - rStart) ** 2) / L);
    for (const n of notes) {
      const e = warp(n.start + n.dur);
      n.start = warp(n.start);
      n.dur = Math.max(0.05, e - n.start);
    }
    for (const c of chords) {
      const e = warp(c.start + c.dur);
      c.start = warp(c.start);
      c.dur = e - c.start;
    }
    for (let i = 0; i < barBeats.length; i++) barBeats[i] = warp(barBeats[i]);
    return Math.ceil(warp(total));
  }

  // 정박 기준으로 한 손의 동시 발음 수와 음정을 줄인다. 오른손은 선율, 왼손은 저음 우선.
  function playable(notes, difficulty, span) {
    if (difficulty === 'advanced' && !span) return notes;
    const easy = difficulty === 'beginner';
    const limit = span || (easy ? 9 : 12);
    const out = [];
    for (const hand of ['melody', 'comp']) {
      const right = hand === 'melody';
      const maxKeys = easy ? 1 : difficulty === 'intermediate' ? 3 : 5;
      const sorted = notes.filter(n => n.part === hand).sort((a, b) =>
        a.start - b.start || (right ? b.pitch - a.pitch : a.pitch - b.pitch));
      let active = [], last = -Infinity;
      for (const n of sorted) {
        if (easy && !right && n.start < last + 0.9) continue;
        if (easy && right && n.h && n.start > last && n.start - last < 0.4) continue;
        active = active.filter(p => p.start + p.dur > n.start + EPS);
        const fits = p => Math.abs(p.pitch - n.pitch) <= limit && p.pitch !== n.pitch;
        const current = active.filter(p => Math.abs(p.start - n.start) < EPS);
        if (current.length >= maxKeys || !current.every(fits)) continue;
        const keep = active.filter(fits).slice(-(maxKeys - 1));
        active = active.filter(p => {
          if (maxKeys > 1 && keep.includes(p)) return true;
          p.dur = Math.max(0.03, n.start - p.start - 0.02);
          return false;
        });
        out.push(n);
        active.push(n);
        last = n.start;
      }
    }
    return out;
  }

  function pedalChanges(chords, meter) {
    const events = [];
    for (const c of chords) {
      const end = c.start + c.dur;
      for (let t = c.start; t < end - EPS; t += meter) {
        const release = Math.min(end, t + meter) - 0.08;
        if (release > t + 0.2) events.push({ beat: t, value: 1 }, { beat: release, value: 0 });
      }
    }
    return events;
  }

  // ---------- 전체 편곡 ----------

  const DEFAULTS = { difficulty: 'advanced', handSpan: 0, pedal: false, impro: 0.5, harmony: null, form: null, swing: null, tempo: null, seed: 1 };

  function arrangePiano(song, opts) {
    const A = JZ.ARR;
    const o = { ...DEFAULTS, ...opts };
    const easy = o.difficulty === 'beginner';
    if (easy) o.impro = 0;
    const technique = o.pianoTechnique ?? o.genre;
    const automatic = !Object.hasOwn(GENRES, technique);
    const genre = automatic ? AUTO_TECHNIQUE[o.style] || 'popballad' : technique;
    const S = JZ.STYLES[o.style];
    const G = { ...GENRES[genre], ...S };
    if (automatic && ['lofi', 'funk', 'poprock', 'reggae'].includes(o.style)) G.lh = 'groove';
    const defaults = JZ.ENSEMBLE_STYLES[o.style] || G;
    const harmony = o.harmony || defaults.harmony;
    const form = o.form || defaults.form;
    const swing = o.swing ?? defaults.swing;
    const rng = makeRng((o.seed * 7919 + 101) >>> 0);
    const meter = song.meter, N = song.bars;
    const level = { basic: 0, tension: 1, reharm: 2 }[harmony] ?? 1;
    const names = spelling(song.key);
    const bpm = Math.round(o.tempo || song.bpm || 90);

    // 오른손 윗성부가 C5~C6 근처에 오도록 옥타브를 옮긴다
    const pitches = song.melody.map((n) => n.pitch).sort((a, b) => a - b);
    const median = pitches.length ? pitches[pitches.length >> 1] : 76;
    const lo0 = pitches[0] ?? 70, hi0 = pitches[pitches.length - 1] ?? 82;
    let shift = 12 * Math.round((76 - median) / 12);
    while (hi0 + shift > 98 && median + shift - 12 >= 62) shift -= 12;
    while (lo0 + shift < 57 && hi0 + shift + 12 <= 98) shift += 12;
    const range = { lo: clamp(lo0 + shift - 3, 62, 78), hi: 0, meter };
    range.hi = clamp(hi0 + shift + 5, range.lo + 14, 98);
    const pentaIv = song.key.mode === 'major' ? [0, 2, 3, 4, 7, 9] : [0, 3, 5, 6, 7, 10];
    range.penta = new Set(pentaIv.map((i) => mod12(song.key.tonic + i)));

    const headChords = pianoChords(song, level, rng, G);
    const varyChords = G.richer && level < 2 ? pianoChords(song, level + 1, rng, G) : headChords;

    const timeline = [];
    const sections = [];
    let cursor = 0;
    const addSection = (name, kind, chords, bars) => {
      sections.push({ name, kind, start: cursor, bars });
      for (const c of chords) timeline.push({ ...c, start: c.start + cursor, kind });
      cursor += bars * meter;
    };

    // 인트로: 재즈 계열은 I–VI–ii–V 턴어라운드, 나머지는 곡 첫 코드들을 깔고 시작
    if (G.intro === 'turnaround') {
      const ic = A.introChords(song.key, meter, level);
      const chords = G.dominant ? ic.chords.map((c) => (fam(c.type) === 'maj' ? { ...c, type: 'dom7' } : c)) : ic.chords;
      addSection('인트로', 'intro', chords, ic.bars);
    } else {
      const ib = meter === 4 ? 2 : 4;
      const vamp = headChords
        .filter((c) => c.start < ib * meter - EPS)
        .map((c) => ({ ...c, dur: Math.min(c.dur, ib * meter - c.start), added: false }));
      addSection('인트로', 'intro', vamp, ib);
    }
    const headStart = cursor;
    addSection('테마', 'head', headChords, N);
    // 변주 코러스: 긴 곡(40마디 넘게)은 마지막 8마디만
    const outOffset = form === 'solo' && N > 40 ? (N - 8) * meter : 0;
    let varStart = null;
    if (form === 'solo') {
      varStart = cursor;
      const src = outOffset
        ? varyChords
          .filter((c) => c.start + c.dur > outOffset + EPS)
          .map((c) => ({ ...c, start: Math.max(c.start, outOffset) - outOffset, dur: c.start + c.dur - Math.max(c.start, outOffset) }))
        : varyChords;
      addSection('변주', 'solo', src, N - outOffset / meter);
    }
    const chordAt = A.makeChordAt(timeline);

    // ---- 오른손 ----
    // 멜로디에 섞여 들어온 아주 낮은 음은 옥타브 올려 오른손 자리(A3 위)에 둔다
    const liftLow = (notes) => {
      for (const n of notes) while (n.pitch < RH_MIN) n.pitch += 12;
      return notes;
    };
    const headLevel = form === 'solo' ? o.impro * 0.7 : o.impro;
    let melLine = liftLow(A.varyMelody(song.melody, headStart, shift, chordAt, song.key, headLevel, range, rng, G.orn, o));
    let rh = harmonize(melLine, chordAt, G.voice.head, meter, rng);
    if (form === 'solo') {
      const outMel = song.melody.filter((n) => n.start >= outOffset - EPS).map((n) => ({ ...n, start: n.start - outOffset }));
      const up = G.voice.vary.up && hi0 + shift + 12 <= 100 ? G.voice.vary.up : 0;
      const vRange = { ...range, lo: range.lo + up, hi: Math.min(102, range.hi + up) };
      const varMel = liftLow(A.varyMelody(outMel, varStart, shift + up, chordAt, song.key, easy ? 0 : Math.min(1, o.impro + 0.2), vRange, rng, G.orn, o));
      melLine = melLine.concat(varMel);
      rh = rh.concat(harmonize(varMel, chordAt, G.voice.vary, meter, rng));
    }
    if (!easy && o.preserve !== 1 && G.trills) {
      const trilled = addTrills(rh.filter((n) => !n.h), chordAt, rng, (0.15 + 0.3 * o.impro) * (1 - (o.preserve || 0)));
      rh = trilled.concat(rh.filter((n) => n.h));
      melLine = trilled;
    }
    const playEnd = cursor;
    if (!easy && o.preserve !== 1 && G.fills) {
      for (const n of gapFills(G.fills, rh, chordAt, rng, (0.25 + 0.5 * o.impro) * (1 - (o.preserve || 0)), headStart, playEnd, range)) rh.push(n);
    }
    const introSegs = timeline.filter((c) => c.kind === 'intro').map((c) => ({ ch: c, t0: c.start, len: c.dur }));
    if (G.rhIntro) rh.push(...introRH(G.rhIntro, introSegs, rng));

    // ---- 엔딩 지점 ----
    melLine.sort((a, b) => a.start - b.start);
    const lastChord = timeline[timeline.length - 1];
    const lastMel = melLine[melLine.length - 1];
    const finalHit = Math.max(lastChord.start - 0.5, lastMel ? Math.round(lastMel.start * 2) / 2 : lastChord.start);
    const tail = G.ending === 'cadenza' ? 3 : G.ending === 'bell' ? 2 : 0;
    let total = Math.ceil(finalHit + meter + tail);
    lastChord.dur = total - lastChord.start;
    if (!lastChord.locked && G.dominant) lastChord.type = 'dom9';
    else if (!lastChord.locked && level > 0 && fam(lastChord.type) === 'maj') lastChord.type = '69';
    rh = rh.filter((n) => n === lastMel || n.start < finalHit - EPS);

    // ---- 왼손 (오른손 아래에 머물도록) ----
    const floorByBeat = [];
    for (const n of rh) {
      for (let b = Math.floor(n.start); b < Math.ceil(n.start + n.dur); b++) floorByBeat[b] = Math.min(floorByBeat[b] ?? 999, n.pitch);
    }
    const lhTop = (t0, t1) => {
      let f = 999;
      for (let b = Math.floor(t0); b < Math.ceil(t1); b++) f = Math.min(f, floorByBeat[b] ?? 999);
      return Math.min(G.lh === 'stride' ? 66 : 64, f - 2);
    };
    const { notes: lh, lastBass } = leftHand(G, timeline, chordAt, meter, finalHit, lhTop, rng);

    // ---- 마지막 화음: 왼손 저음부터 오른손 꼭대기까지 굴려서 ----
    const T = TYPES[lastChord.type];
    const top = lastMel ? lastMel.pitch : 76;
    const rhBlock = blockUnder(top, lastChord, 3);
    const lhLimit = Math.min(...rhBlock, top) - 1;
    const bass = placeNear(lastChord.root, lastBass, 31, 43);
    const lhRoll = [bass - 12 >= 28 ? bass - 12 : null, bass, bass + fifthOf(T), bass + 12 + thirdOf(T)].filter((p) => p != null && p <= lhLimit);
    let k = 0;
    // 굴림 화음은 스윙 타이밍(tri로 제외)에 눌려 한꺼번에 울리지 않게 간격을 그대로 둔다
    for (const p of lhRoll) lh.push({ part: 'comp', pitch: p, start: finalHit + 0.05 * k++, dur: 0, vel: k === 1 ? 0.55 : 0.42, tri: true });
    for (const p of rhBlock.slice().reverse()) rh.push({ part: 'melody', pitch: p, start: finalHit + 0.05 * k++, dur: 0, vel: 0.42, h: true, tri: true });
    if (lastMel) {
      lastMel.start = finalHit + 0.05 * k;
      lastMel.vel = Math.max(lastMel.vel, 0.66);
      lastMel.tri = true;
    }
    // 클래식: 화음 뒤에 위로 쓸어 올리는 아르페지오 / 뉴에이지: 높은 종소리 한 음
    if (G.ending === 'cadenza') {
      const tones = chordTonesIn(lastChord, top - 12, Math.min(100, top + 14), false);
      const t0 = finalHit + 1.5;
      tones.forEach((p, i) => rh.push({ part: 'melody', pitch: p, start: t0 + i * 0.25, dur: i === tones.length - 1 ? 0 : 0.3, vel: 0.36 + i * 0.015, tri: true }));
    } else if (G.ending === 'bell') {
      const bell = chordTonesIn(lastChord, top + 7, Math.min(100, top + 19), false).pop();
      if (bell) rh.push({ part: 'melody', pitch: bell, start: finalHit + 1.5, dur: 0, vel: 0.38, tri: true });
    }
    const raw = rh.concat(A.thinComp(lh, meter, finalHit, o));
    for (const n of raw) if (!n.dur || n.start + n.dur > total - 0.2) n.dur = Math.max(0.3, total - n.start - 0.3);
    sections.push({ name: '엔딩', kind: 'ending', start: Math.floor(finalHit / meter) * meter, bars: 1 });

    // ---- 셈여림, 스윙, 리타르단도 ----
    const all = playable(raw, o.difficulty, o.handSpan);
    const score = {
      total,
      notes: all.map(({ part, pitch, start, dur }) => ({ part, pitch: clamp(Math.round(pitch), 21, 108), start, dur })),
      pedal: o.pedal ? pedalChanges(timeline, meter) : [],
    };
    dynamics(all, sections, meter);
    const r = 0.5 + clamp(swing, 0, 1) * 0.25;
    const unit = G.feel || 0.5;
    const ratio = unit === 0.5 ? 0.5 + (r - 0.5) * clamp((280 - bpm) / 160, 0.35, 1) : r;
    A.applyFeel(all, ratio, rng, unit, o);
    const chords = timeline.map((c) => ({ start: c.start, dur: c.dur, root: c.root, type: c.type, symbol: chordSymbol(c, names), added: !!c.added }));
    score.chords = chords.map(({ start, symbol }) => ({ start, symbol }));
    score.barBeats = Array.from({ length: Math.ceil(total / meter) }, (_, i) => i * meter);
    total = ritard(all, chords, Math.max(0, finalHit - meter), total, score.barBeats);
    chords[chords.length - 1].dur = total - chords[chords.length - 1].start;
    const notes = all
      .map((n) => ({ part: n.part, pitch: clamp(Math.round(n.pitch), 21, 108), start: n.start, dur: n.dur, vel: n.vel, tri: n.tri }))
      .sort((a, b) => a.start - b.start);

    return {
      name: song.name,
      style: o.style || genre,
      genre,
      piano: true,
      score,
      pedal: o.pedal ? pedalChanges(chords, meter) : [],
      sound: { lead: 'piano', comp: 'piano', bass: 'piano' },
      fx: S?.fx || null,
      bpm,
      meter,
      total,
      key: song.key,
      swingRatio: ratio,
      sections,
      chords,
      notes,
      melodyShift: shift,
      headStart,
      outStart: varStart,
      outOffset,
    };
  }

  Object.assign(JZ, { PIANO_GENRES: GENRES, arrangePiano });
})(typeof window !== 'undefined' ? window : globalThis);
