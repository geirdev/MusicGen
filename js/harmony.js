// 밴드·피아노 화성 선택, 리하모니, 코드와 음계 조회
(function (root) {
  const JZ = root.JZ;
  const { TYPES, mod12 } = JZ;
  const EPS = 1e-6;
  const isInt = (t) => Math.abs(t - Math.round(t)) < 1e-3;
  const fam = (type) => TYPES[type].family;

  // ---------- 화성: 재즈 코드로 바꾸기 ----------

  function melodyIn(mel, t0, t1) {
    return mel.filter((n) => n.start < t1 - EPS && n.start + n.dur > t0 + EPS);
  }

  // 멜로디와 코드가 얼마나 부딪히는지 (0 = 잘 어울림)
  function clash(type, rootPc, notes) {
    const T = TYPES[type];
    let pen = 0, tot = 0, rootW = 0;
    for (const n of notes) {
      const w = n.dur * (isInt(n.start) ? 1.5 : 0.6);
      tot += w;
      const iv = mod12(n.pitch - rootPc);
      if (iv === 0) rootW += w;
      if (T.tones.includes(iv)) continue;
      pen += T.ok.includes(iv) ? w * 0.1 : w;
    }
    if (!tot) return 0;
    let s = pen / tot;
    // 멜로디가 근음에 머물 때 바로 아래 장7도는 탁하게 들린다
    if ((type === 'maj7' || type === 'maj9') && rootW / tot > 0.3) s += 0.25;
    return s;
  }

  const FAMILY_ALTS = {
    maj: ['maj9', '69', 'add9', 'maj7'],
    min: ['m9', 'm7', 'm11', 'm6'],
    dom: ['dom13', 'dom9', 'dom7', 'dom7b9', 'sus'],
    hdim: ['m7b5'],
    dim: ['dim7'],
  };

  function fitType(type, rootPc, notes) {
    let best = type, bestPen = clash(type, rootPc, notes);
    for (const alt of FAMILY_ALTS[fam(type)]) {
      const p = clash(alt, rootPc, notes);
      if (p < bestPen - 0.12) { best = alt; bestPen = p; }
    }
    return best;
  }

  function plainType(ch, key) {
    const deg = mod12(ch.root - key.tonic);
    if (ch.q === 'maj') {
      const majDegrees = key.mode === 'major' ? [0, 5, 8, 3, 1] : [3, 8, 0];
      return majDegrees.includes(deg) ? 'maj7' : 'dom7';
    }
    if (ch.q === 'min') return 'm7';
    if (ch.q === 'dom') return 'dom7';
    if (ch.q === 'hdim') return 'm7b5';
    return 'dim7';
  }

  // 텐션을 고르는 기본 비율. 스타일마다 styles.js의 color로 덮어쓴다
  const DEFAULT_COLOR = {
    maj: [['maj9', '69', 'maj7'], [0.5, 0.3, 0.2]],
    min: [['m9', 'm11', 'm7'], [0.5, 0.2, 0.3]],
    tonicMin: [['m9', 'm6'], [0.6, 0.4]],
    domRes: [['dom13', 'dom9', 'alt'], [0.5, 0.35, 0.15]],
    dom: [['dom9', 'dom13', 'sus'], [0.45, 0.4, 0.15]],
  };

  function colorType(c, next, key, rng, isLast, style) {
    const C = { ...DEFAULT_COLOR, ...(style.color || {}) };
    const deg = mod12(c.root - key.tonic);
    const down5 = next && mod12(next.root - c.root) === 5;
    const nextMinor = next && (fam(next.type) === 'min' || fam(next.type) === 'hdim');
    switch (c.type) {
      case 'maj7':
        return isLast ? '69' : rng.weighted(...C.maj);
      case 'm7':
        if (key.mode === 'minor' && deg === 0) return isLast ? 'm6' : rng.weighted(...C.tonicMin);
        return rng.weighted(...C.min);
      case 'dom7':
        if (down5 && nextMinor) return 'dom7b9';
        if (down5) return rng.weighted(...C.domRes);
        return rng.weighted(...C.dom);
      default:
        return c.type;
    }
  }

  // 네 마디 넘게 머무는 코드는 두 마디마다 IV나 ii-V로 움직임을 준다
  function breakLong(chords, meter, ok, rng) {
    const out = [];
    for (const X of chords) {
      const f = fam(X.type);
      if (X.dur < 4 * meter || (f !== 'maj' && f !== 'min')) {
        out.push(X);
        continue;
      }
      const minor = f === 'min';
      const xEnd = X.start + X.dur;
      let t = X.start;
      while (t + 2 * meter <= xEnd - 2 * meter + EPS) {
        const b2 = t + meter;
        let placed = null;
        for (const op of rng.chance(0.55) ? ['iiV', 'IV'] : ['IV', 'iiV']) {
          if (op === 'iiV') {
            const ii = { root: mod12(X.root + 2), type: minor ? 'm7b5' : 'm9' };
            const V = { root: mod12(X.root + 7), type: minor ? 'dom7b9' : 'dom13' };
            if (meter === 4 && ok(ii.root, ii.type, b2, b2 + 2) && ok(V.root, V.type, b2 + 2, b2 + 4)) {
              placed = [{ ...ii, start: b2, dur: 2, added: true }, { ...V, start: b2 + 2, dur: 2, added: true }];
            } else if (meter !== 4 && ok(V.root, V.type, b2, b2 + meter)) {
              placed = [{ ...V, start: b2, dur: meter, added: true }];
            }
          } else {
            const IV = { root: mod12(X.root + 5), type: minor ? 'm9' : 'maj9' };
            if (ok(IV.root, IV.type, b2, b2 + meter)) placed = [{ ...IV, start: b2, dur: meter, added: true }];
          }
          if (placed) break;
        }
        if (placed) out.push({ ...X, start: t, dur: meter }, ...placed);
        else out.push({ ...X, start: t, dur: 2 * meter });
        t += 2 * meter;
      }
      out.push({ ...X, start: t, dur: xEnd - t });
    }
    // 이웃한 같은 코드는 합친다
    const merged = [];
    for (const c of out) {
      const last = merged[merged.length - 1];
      if (last && last.root === c.root && last.type === c.type) last.dur += c.dur;
      else merged.push({ ...c });
    }
    return merged;
  }

  // 리하모니: ii-V 삽입, 부속 도미넌트, 트라이톤 대리코드
  function reharm(chords, song, rng) {
    const meter = song.meter, mel = song.melody;
    const ok = (root, type, t0, t1) => clash(type, root, melodyIn(mel, t0, t1)) < 0.3;
    const dominantInto = (Y, t0, t1) => {
      const minorTarget = fam(Y.type) === 'min' || fam(Y.type) === 'hdim';
      const vRoot = mod12(Y.root + 7);
      const subRoot = mod12(Y.root + 1);
      if (rng.chance(0.3) && ok(subRoot, 'sub7', t0, t1)) return { root: subRoot, type: 'sub7' };
      const vType = minorTarget ? 'dom7b9' : rng.weighted(['dom13', 'dom9', 'alt'], [0.45, 0.35, 0.2]);
      if (ok(vRoot, vType, t0, t1)) return { root: vRoot, type: vType };
      if (ok(vRoot, 'dom9', t0, t1)) return { root: vRoot, type: 'dom9' };
      return null;
    };
    chords = breakLong(chords, meter, ok, rng);
    const out = [];
    for (let i = 0; i < chords.length; i++) {
      const X = chords[i], Y = chords[i + 1];
      const xEnd = X.start + X.dur;
      const canTarget = Y && fam(Y.type) !== 'dim' && Y.root !== X.root && fam(X.type) !== 'dom';
      const isTonic = X.root === song.key.tonic && i > 0 && i < chords.length - 1;

      // 0) 같은 길이 두 코드를 다음 코드로 가는 ii-V로 (X Y | Z → ii V | Z)
      const Z = chords[i + 2];
      if (Y && Z && X.dur === Y.dur && X.dur >= 2 && i > 0 && !X.added && !Y.added && fam(Z.type) !== 'dim'
          && mod12(Y.root - Z.root) !== 7 && Z.root !== X.root && rng.chance(0.4)) {
        const minorTarget = fam(Z.type) === 'min' || fam(Z.type) === 'hdim';
        const ii = { root: mod12(Z.root + 2), type: minorTarget ? 'm7b5' : 'm9' };
        const V = dominantInto(Z, Y.start, Y.start + Y.dur);
        if (V && clash(ii.type, ii.root, melodyIn(mel, X.start, xEnd)) < 0.35) {
          out.push({ ...X, ...ii, added: true });
          out.push({ ...Y, ...V, added: true });
          i++;
          continue;
        }
      }
      // 0a) 으뜸화음 대리: 장조 I → iii7·vi7, 단조 i → bVImaj7
      if (isTonic && !X.added && rng.chance(0.3)) {
        const subs = song.key.mode === 'major' && fam(X.type) === 'maj'
          ? [{ root: mod12(X.root + 4), type: 'm7' }, { root: mod12(X.root + 9), type: 'm9' }]
          : song.key.mode === 'minor' && fam(X.type) === 'min' ? [{ root: mod12(X.root + 8), type: 'maj9' }] : [];
        const sub = subs.length ? rng.pick(subs) : null;
        if (sub && ok(sub.root, sub.type, X.start, xEnd)) {
          out.push({ ...X, ...sub, added: true });
          continue;
        }
      }
      // 0b) IV로 가기 전의 I는 I7으로 (블루지한 부속 도미넌트)
      if (Y && fam(X.type) === 'maj' && mod12(Y.root - X.root) === 5 && fam(Y.type) !== 'dom' && X.dur <= 4 && rng.chance(0.45)) {
        if (X.dur === 4 && meter === 4 && ok(X.root, 'dom9', xEnd - 2, xEnd)) {
          out.push({ ...X, dur: 2 });
          out.push({ ...X, start: xEnd - 2, dur: 2, type: 'dom9', added: true });
          continue;
        }
        if (X.dur <= 3 && ok(X.root, 'dom9', X.start, xEnd)) {
          out.push({ ...X, type: 'dom9', added: true });
          continue;
        }
      }

      // 1) 두 마디 이상 이어지는 코드: 마지막 마디를 다음 코드로 가는 ii-V로
      if (canTarget && X.dur >= 2 * meter) {
        const barStart = xEnd - meter;
        const minorTarget = fam(Y.type) === 'min' || fam(Y.type) === 'hdim';
        const ii = { root: mod12(Y.root + 2), type: minorTarget ? 'm7b5' : 'm9' };
        if (meter === 4) {
          const V = dominantInto(Y, barStart + 2, xEnd);
          if (V && ii.root !== X.root && ok(ii.root, ii.type, barStart, barStart + 2)) {
            out.push({ ...X, dur: X.dur - meter });
            out.push({ ...ii, start: barStart, dur: 2, added: true });
            out.push({ ...V, start: barStart + 2, dur: 2, added: true });
            continue;
          }
        } else {
          const V = dominantInto(Y, barStart, xEnd);
          if (V) {
            out.push({ ...X, dur: X.dur - meter });
            out.push({ ...V, start: barStart, dur: meter, added: true });
            continue;
          }
        }
      }
      // 2) 한 마디짜리 코드: 후반 두 박을 다음 코드의 도미넌트로
      if (canTarget && meter === 4 && X.dur === 4 && mod12(Y.root - X.root) !== 5 && rng.chance(0.55)) {
        const V = dominantInto(Y, xEnd - 2, xEnd);
        if (V && V.root !== X.root) {
          out.push({ ...X, dur: 2 });
          out.push({ ...V, start: xEnd - 2, dur: 2, added: true });
          continue;
        }
      }
      // 3) 5도 아래로 해결하는 도미넌트는 가끔 트라이톤 대리코드로
      if (Y && fam(X.type) === 'dom' && mod12(Y.root - X.root) === 5 && rng.chance(0.4)) {
        const sRoot = mod12(X.root + 6);
        if (ok(sRoot, 'sub7', X.start, xEnd)) {
          out.push({ ...X, root: sRoot, type: 'sub7', added: true });
          continue;
        }
      }
      out.push({ ...X });
    }
    return out;
  }

  function jazzify(song, level, rng, style) {
    const key = song.key;
    let chords = song.chords.map((c) => ({ root: c.root, type: plainType(c, key), start: c.start, dur: c.dur }));
    if (level >= 1) {
      const plain = chords;
      chords = plain.map((c, i) => ({ ...c, type: colorType(c, plain[i + 1], key, rng, i === plain.length - 1, style) }));
    }
    // 펑크: 장화음을 블루지한 도미넌트 9로 (멜로디와 안 부딪힐 때만)
    if (style.majToDom) {
      chords = chords.map((c, i) => (fam(c.type) === 'maj' && i < chords.length - 1 && rng.chance(style.majToDom)
        && clash('dom9', c.root, melodyIn(song.melody, c.start, c.start + c.dur)) < 0.3 ? { ...c, type: 'dom9' } : c));
    }
    if (level >= 2) chords = reharm(chords, song, rng);
    if (level >= 1) {
      chords = chords.map((c) => ({ ...c, type: fitType(c.type, c.root, melodyIn(song.melody, c.start, c.start + c.dur)) }));
    }
    return chords;
  }

  // 인트로: I–VI7–ii–V 턴어라운드
  function introChords(key, meter, level) {
    const T = key.tonic, minor = key.mode === 'minor', plain = level === 0;
    const I = { root: T, type: minor ? (plain ? 'm7' : 'm9') : plain ? 'maj7' : '69' };
    const VI = { root: mod12(T + 9), type: plain ? 'dom7' : 'dom7b9' };
    const ii = { root: mod12(T + 2), type: minor ? 'm7b5' : plain ? 'm7' : 'm9' };
    const V = { root: mod12(T + 7), type: plain ? 'dom7' : minor ? 'dom7b9' : 'dom13' };
    const seq = meter === 4
      ? minor ? [[I, 4], [ii, 2], [V, 2]] : [[I, 2], [VI, 2], [ii, 2], [V, 2]]
      : minor ? [[I, 6], [ii, 3], [V, 3]] : [[I, 3], [VI, 3], [ii, 3], [V, 3]];
    const chords = [];
    let t = 0;
    for (const [c, d] of seq) {
      chords.push({ ...c, start: t, dur: d });
      t += d;
    }
    return { chords, bars: t / meter };
  }

  function makeChordAt(timeline) {
    return (t) => {
      let lo = 0, hi = timeline.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (timeline[mid].start <= t + EPS) lo = mid;
        else hi = mid - 1;
      }
      return timeline[lo];
    };
  }

  // ---------- 멜로디 라인 도구 ----------

  function chordTonesAbs(ch, lo, hi) {
    const T = TYPES[ch.type];
    const ivs = new Set(T.tones);
    if (T.ok.includes(2)) ivs.add(2); // 9도는 거의 항상 쓸 수 있다
    const out = [];
    for (let p = lo; p <= hi; p++) if (ivs.has(mod12(p - ch.root))) out.push(p);
    return out;
  }

  function inScale(p, ch) {
    return TYPES[ch.type].scale.includes(mod12(p - ch.root));
  }

  function scaleStep(p, dir, ch) {
    for (let q = p + dir; Math.abs(q - p) <= 3; q += dir) if (inScale(q, ch)) return q;
    return p + dir * 2;
  }

  function nearestChordTone(p, ch, lo, hi) {
    const tones = chordTonesAbs(ch, lo, hi);
    let best = p, d = Infinity;
    for (const q of tones) if (Math.abs(q - p) < d) { d = Math.abs(q - p); best = q; }
    return best;
  }

  JZ.ARR = { jazzify, introChords, makeChordAt, melodyIn, clash, fam, fitType, chordTonesAbs, inScale, scaleStep, nearestChordTone };
  JZ.jazzify = jazzify;
})(typeof window !== 'undefined' ? window : globalThis);
