// 곡 모델 → 스타일별 편곡.
// 인트로 → 테마(멜로디 변주) → 즉흥 솔로 → 테마 → 엔딩 구성으로
// 멜로디, 컴핑, 베이스, 드럼을 만든다. 스타일 정의는 styles.js. 시간 단위는 박.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});
  const { TYPES, mod12, makeRng, placeNear, spelling, chordSymbol } = JZ;

  const EPS = 1e-6;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const isInt = (t) => Math.abs(t - Math.round(t)) < 1e-3;
  const fam = (type) => TYPES[type].family;

  const DEFAULTS = { style: 'swing', swing: 0.6, impro: 0.55, harmony: 'tension', bass: 'auto', form: 'solo', seed: 1, tempo: null };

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

  // 다음 음 고르기: 스케일 안에서, 정박엔 코드톤, 목표음 쪽으로 끌리게.
  // pcs를 주면 그 음 집합(예: 펜타토닉) 안에서만 고른다
  function chooseNext(p, t, ch, dir, target, stepsLeft, range, rng, pcs) {
    const cands = [], weights = [];
    const ideal = target != null && stepsLeft > 0 ? p + (target - p) / stepsLeft : null;
    const tones = TYPES[ch.type].tones;
    for (let q = p - 5; q <= p + 5; q++) {
      if (q === p || q < range.lo || q > range.hi) continue;
      const iv = mod12(q - ch.root);
      if (pcs && !pcs.has(mod12(q))) continue;
      const scaleTone = pcs ? true : inScale(q, ch);
      if (!scaleTone && isInt(t)) continue; // 정박엔 반음 경과음 금지
      let w = Math.exp(-Math.abs(q - p) / 2.2) * (scaleTone ? 1 : 0.25);
      if (isInt(t) && tones.includes(iv)) w *= 2.6;
      if (dir) w *= Math.sign(q - p) === dir ? 1.7 : 0.55;
      if (ideal != null) w *= Math.exp(-Math.abs(q - ideal) / 2.5);
      cands.push(q);
      weights.push(w);
    }
    return cands.length ? rng.weighted(cands, weights) : p;
  }

  // t0~t1 구간을 8분(또는 16분) 라인으로 채우고 toP로 접근
  function line(t0, t1, fromP, toP, chordAt, range, rng, vel, unit = 0.5, pcs = null) {
    const out = [];
    const n = Math.round((t1 - t0) / unit);
    if (n < 1) return out;
    let p = fromP;
    const arpUp = n >= 4 && rng.chance(0.5);
    for (let k = 0; k < n; k++) {
      const t = t0 + k * unit;
      const ch = chordAt(t);
      let q;
      if (k === n - 1 && toP != null) {
        const from = p < toP ? -1 : 1;
        q = rng.chance(0.65) ? toP + from : scaleStep(toP, from, ch);
        if (q === p) q = toP - from;
      } else if (arpUp && k < 2) {
        const up = chordTonesAbs(ch, p + 1, p + 7);
        q = up.length ? up[0] : scaleStep(p, 1, ch);
      } else {
        q = chooseNext(p, t, ch, 0, toP, n - k, range, rng, pcs);
      }
      q = clamp(q, range.lo, range.hi);
      out.push({ part: 'melody', pitch: q, start: t, dur: unit, vel: vel + (isInt(t) ? -0.04 : 0.04) });
      p = q;
    }
    return out;
  }

  // ---------- 테마 변주 ----------

  function varyMelody(mel, offset, shift, chordAt, key, level, range, rng, orn, opts = {}) {
    const keep = opts.preserve || 0, rhythm = opts.rhythm || 0;
    level *= 1 - keep;
    orn = { ...orn, antic: orn.antic * (1 - rhythm), delay: orn.delay * (1 - rhythm),
      staccato: orn.staccato * (1 - rhythm) };
    const fold = (p) => (p > 108 ? p - 12 * Math.ceil((p - 108) / 12) : p);
    const src = mel.map((n) => ({
      pitch: fold(n.pitch + shift),
      start: n.start + offset,
      timingOffset: n.timingOffset || 0,
      dur: n.dur,
      vel: clamp(0.5 + n.vel * 0.4, 0.5, 0.9),
    }));
    for (let i = 0; i < src.length - 1; i++) {
      src[i].dur = Math.min(src[i].dur, Math.max(0.125, src[i + 1].start - src[i].start));
    }
    const out = [];
    const blueTargets = key.mode === 'major' ? [mod12(key.tonic + 4), mod12(key.tonic + 7)] : [mod12(key.tonic + 7)];
    const pcs = orn.penta ? range.penta : null;
    const au = orn.antUnit;
    const emit = (n) => out.push({ part: 'melody', ...n });
    const lastOut = () => out[out.length - 1];
    const freeBefore = (t) => {
      const prev = lastOut();
      if (!prev) return Math.min(2, t - offset);
      const room = t - (prev.start + prev.dur);
      const steal = Math.max(0, prev.dur - 0.5);
      return room + steal;
    };
    const trimPrevTo = (t) => {
      const prev = lastOut();
      if (prev && prev.start + prev.dur > t) prev.dur = Math.max(0.25, t - prev.start);
    };

    for (let i = 0; i < src.length; i++) {
      const n = { ...src[i] };
      const next = src[i + 1];
      const pos = (((n.start - offset) % range.meter) + range.meter) % range.meter; // 마디 안 위치
      const strong = isInt(n.start) && (Math.abs(pos) < EPS || (range.meter === 4 && Math.abs(pos - 2) < EPS));

      // 당겨 치기(앤티시페이션) / 늦게 들어가기
      const prev = lastOut();
      if (strong && n.dur >= 0.75 && freeBefore(n.start) >= au && (!prev || prev.start < n.start - au - 0.25) && rng.chance(orn.antic * level)) {
        trimPrevTo(n.start - au);
        n.start -= au;
        n.dur += au;
        n.vel += 0.05;
      } else if (isInt(n.start) && n.dur >= 1.5 && rng.chance(orn.delay * level)) {
        n.start += 0.5;
        n.dur -= 0.5;
      }

      // 앞꾸밈: 에워싸기, 반음 접근, 블루노트 슬라이드
      const space = freeBefore(n.start);
      const ch = chordAt(n.start);
      if (n.dur >= 0.75 && space >= 1 && rng.chance(orn.enclose * level)) {
        trimPrevTo(n.start - 1);
        emit({ pitch: scaleStep(n.pitch, 1, ch), start: n.start - 1, dur: 0.5, vel: n.vel - 0.1 });
        emit({ pitch: n.pitch - 1, start: n.start - 0.5, dur: 0.5, vel: n.vel - 0.06 });
      } else if (n.dur >= 0.75 && space >= 0.5 && rng.chance(orn.approach * level)) {
        trimPrevTo(n.start - 0.5);
        emit({ pitch: n.pitch + (rng.chance(0.7) ? -1 : 1), start: n.start - 0.5, dur: 0.5, vel: n.vel - 0.08 });
      } else if (blueTargets.includes(mod12(n.pitch)) && space >= 0.2 && rng.chance(orn.blue * level)) {
        trimPrevTo(n.start - 1 / 6);
        emit({ pitch: n.pitch - 1, start: n.start - 1 / 6, dur: 1 / 6, vel: n.vel - 0.12, tri: true });
      }

      const end = n.start + n.dur;
      const gapAfter = next ? next.start - end : Infinity;
      if (next && n.dur >= 2 && gapAfter < 0.6 && rng.chance(orn.fill * level)) {
        // 긴 음을 잠깐 끌다가 다음 음으로 이어지는 라인 (재즈는 비밥 8분, R&B는 16분 펜타토닉 런)
        const keep = n.dur >= 3 ? 1.5 : 1;
        const fillStart = Math.ceil((n.start + keep) * 2 - EPS) / 2;
        const fillEnd = orn.fillUnit < 0.5 ? Math.max(fillStart + 0.5, next.start - rng.pick([0.5, 1, 1.5])) : next.start;
        emit({ ...n, dur: (orn.fillUnit < 0.5 ? fillEnd : fillStart) - n.start });
        const fill = line(orn.fillUnit < 0.5 ? fillEnd : fillStart, next.start, n.pitch, next.pitch, chordAt, range, rng, n.vel - 0.06, orn.fillUnit, pcs);
        for (const f of fill) out.push(f);
      } else if (isInt(n.start) && Math.abs(n.dur - 1) < EPS && rng.chance(orn.turn * level)) {
        // 셋잇단 턴
        const up = scaleStep(n.pitch, 1, ch);
        emit({ ...n, dur: 1 / 3, tri: true });
        emit({ pitch: up, start: n.start + 1 / 3, dur: 1 / 3, vel: n.vel - 0.1, tri: true });
        emit({ ...n, start: n.start + 2 / 3, dur: 1 / 3, vel: n.vel - 0.05, tri: true });
      } else {
        emit(n);
        // 멜로디가 쉬는 자리엔 피아노가 짧게 대답한다
        if (next && gapAfter >= 2 && rng.chance(orn.respond * level)) {
          const fs = Math.ceil((end + 0.5) * 2 - EPS) / 2;
          const fe = Math.min(next.start - 0.5, fs + 2);
          if (fe - fs >= 1) {
            const fill = line(fs, fe, n.pitch, next.pitch, chordAt, range, rng, n.vel - 0.14, orn.fillUnit, pcs);
            for (const f of fill) out.push(f);
          }
        }
      }
    }
    const notes = out.sort((a, b) => a.start - b.start);
    for (let i = 0; i < notes.length - 1; i++) {
      if (notes[i].start + notes[i].dur > notes[i + 1].start) notes[i].dur = Math.max(0.1, notes[i + 1].start - notes[i].start);
    }
    // 펑크처럼 짧게 끊어 치는 스타일
    if (orn.staccato) for (const x of notes) if (x.dur <= 1.01) x.dur *= 1 - orn.staccato;
    return notes;
  }

  // ---------- 즉흥 솔로 ----------

  function motifsFrom(mel) {
    const motifs = [];
    for (let i = 0; i + 4 < mel.length; i += 3) {
      const seg = mel.slice(i, i + 4);
      if (seg.every((n) => n.dur <= 1.01) && seg[3].start - seg[0].start <= 3) {
        motifs.push(seg.map((n, k) => ({ iv: n.pitch - seg[0].pitch, at: n.start - seg[0].start, dur: Math.min(n.dur, k < 3 ? seg[k + 1].start - n.start : n.dur) })));
      }
    }
    return motifs;
  }

  // cfg: styles.js의 solo (weights 셀 비율, penta 펜타토닉, rest 쉼 길이 배율, staccato)
  function improvise(t0, t1, chordAt, range, density, motifs, rng, cfg = {}) {
    const pcs = cfg.penta ? range.penta : null;
    const W = { eighths: 4, arp: 1.6, run: 1.4, triplet: 0.6 + density, quarter: 1.2, syncop: 0.9, enclose: 1, motif: 0.8, run16: 0, ...(cfg.weights || {}) };
    const cells = Object.keys(W);
    const out = [];
    const push = (pitch, start, dur, vel, tri) => {
      if (start >= t1 - 0.25) return;
      out.push({ part: 'melody', pitch: clamp(pitch, range.lo, range.hi), start, dur: Math.min(dur, t1 - start), vel: clamp(vel, 0.3, 0.95), tri });
    };
    let p = nearestChordTone(Math.round((range.lo + range.hi) / 2), chordAt(t0), range.lo, range.hi);
    let t = t0 + (rng.chance(0.6) ? 0.5 : 1);
    let dir = 1;
    while (t < t1 - 1.5) {
      const phraseLen = rng.weighted([2, 3, 4, 6, 8], [1, 1.4, 2, 0.6 + density, 0.3 + density]);
      const pEnd = Math.min(t1 - 1, t + phraseLen);
      while (t < pEnd - 0.5) {
        const ch = chordAt(t);
        if (p >= range.hi - 2) dir = -1;
        else if (p <= range.lo + 2) dir = 1;
        else if (rng.chance(0.25)) dir = -dir;
        const cell = rng.weighted(cells, cells.map((c) => (c === 'triplet' && !isInt(t)) || (c === 'motif' && !motifs.length) ? 0 : W[c]));
        if (cell === 'eighths') {
          for (let k = 0; k < 4 && t < pEnd; k++) {
            p = chooseNext(p, t, chordAt(t), dir, null, 0, range, rng, pcs);
            push(p, t, 0.5, 0.6 + (isInt(t) ? 0 : 0.08) + rng.range(-0.05, 0.05));
            t += 0.5;
          }
        } else if (cell === 'arp') {
          const tones = chordTonesAbs(ch, range.lo, range.hi);
          let idx = tones.indexOf(nearestChordTone(p, ch, range.lo, range.hi));
          for (let k = 0; k < 4 && t < pEnd && idx >= 0 && idx < tones.length; k++) {
            p = tones[idx];
            push(p, t, 0.5, 0.62 + (isInt(t) ? 0 : 0.07));
            idx += dir;
            t += 0.5;
          }
        } else if (cell === 'run16') {
          // R&B식 16분 펜타토닉 하행 런
          const steps = rng.int(4, 8);
          for (let k = 0; k < steps && t < pEnd; k++) {
            p = chooseNext(p, t, chordAt(t), -1, null, 0, range, rng, pcs);
            push(p, t, 0.25, 0.55 + (k === 0 ? 0.1 : 0) + rng.range(-0.05, 0.05));
            t += 0.25;
          }
          t = Math.ceil(t * 2 - EPS) / 2;
          dir = 1;
        } else if (cell === 'run') {
          const steps = rng.int(4, 6);
          for (let k = 0; k < steps && t < pEnd; k++) {
            p = clamp(scaleStep(p, -1, chordAt(t)), range.lo, range.hi);
            push(p, t, 0.5, 0.6 + (isInt(t) ? 0 : 0.08));
            t += 0.5;
          }
          dir = 1;
        } else if (cell === 'triplet') {
          for (let k = 0; k < 3; k++) {
            p = chooseNext(p, t + k / 3, ch, dir, null, 0, range, rng, pcs);
            push(p, t + k / 3, 1 / 3, 0.52 + (k === 0 ? 0.08 : 0), true);
          }
          t += 1;
        } else if (cell === 'quarter') {
          p = isInt(t) ? nearestChordTone(p + dir * 2, ch, range.lo, range.hi) : chooseNext(p, t, ch, dir, null, 0, range, rng);
          push(p, t, 0.9, 0.64);
          t += 1;
        } else if (cell === 'syncop') {
          if (isInt(t)) t += 0.5;
          p = nearestChordTone(p + dir * 3, chordAt(t), range.lo, range.hi);
          push(p, t, 1.4, 0.7);
          t += 1.5;
        } else if (cell === 'enclose') {
          const tgtT = Math.floor(t + 1 + EPS);
          const target = nearestChordTone(p + dir * 2, chordAt(tgtT), range.lo, range.hi);
          if (tgtT - t >= 1) {
            push(scaleStep(target, 1, chordAt(t)), tgtT - 1, 0.5, 0.58);
            push(target - 1, tgtT - 0.5, 0.5, 0.64);
          } else {
            push(target - 1, tgtT - 0.5, 0.5, 0.64);
          }
          p = target;
          push(p, tgtT, 0.5, 0.68);
          t = tgtT + 0.5;
        } else if (cell === 'motif') {
          const m = rng.pick(motifs);
          const start = nearestChordTone(p, ch, range.lo + 2, range.hi - 7);
          for (const s of m) push(start + s.iv, t + s.at, s.dur * 0.95, 0.66);
          const lastM = m[m.length - 1];
          p = clamp(start + lastM.iv, range.lo, range.hi);
          t += Math.ceil((lastM.at + lastM.dur) * 2 - EPS) / 2;
        }
      }
      // 프레이즈 끝: 코드톤에 착지하고 숨을 쉰다
      if (t < t1 - 1) {
        const landT = isInt(t) && rng.chance(0.5) ? t + 0.5 : t;
        p = nearestChordTone(p + (rng.chance(0.5) ? -1 : 1), chordAt(landT), range.lo, range.hi);
        const d = rng.weighted([0.5, 1, 1.5], [1, 1.5, 1]);
        push(p, landT, d, 0.7);
        t = landT + d;
      }
      t += rng.weighted([1, 1.5, 2, 3, 4], [0.4 + density, 1, 1, 0.6, 0.6 - density * 0.4]) * (cfg.rest || 1);
      t = Math.round(t * 2) / 2;
    }
    out.sort((a, b) => a.start - b.start);
    for (let i = 0; i < out.length - 1; i++) {
      if (out[i].start + out[i].dur > out[i + 1].start) out[i].dur = Math.max(0.1, out[i + 1].start - out[i].start);
    }
    if (cfg.staccato) for (const x of out) if (x.dur <= 1.01) x.dur *= 1 - cfg.staccato;
    return out.filter((n) => n.dur > 0.05);
  }

  // ---------- 컴핑 ----------

  function pickPattern(set, density, rng) {
    const w = set.map((p) => p.w * (density == null ? 1 : p.hits.length <= 1 ? 1.5 - density : p.hits.length >= 3 ? 0.4 + density : 1));
    return rng.weighted(set, w);
  }

  function voicingsFor(ch) {
    const out = [];
    for (const shape of TYPES[ch.type].voicings) {
      for (let r = 36; r <= 76; r++) {
        if (mod12(r) !== ch.root) continue;
        const ps = shape.map((i) => r + i);
        if (ps[0] < 47 || ps[0] > 62 || ps[ps.length - 1] > 77) continue;
        out.push(ps);
      }
    }
    return out;
  }

  function chooseVoicing(ch, prev, floor) {
    let best = null, bestS = Infinity;
    for (const v of voicingsFor(ch)) {
      let s = Math.abs((v[0] + v[v.length - 1]) / 2 - 59) * 0.35;
      if (prev) for (let i = 0; i < Math.min(prev.length, v.length); i++) s += Math.abs(v[i] - prev[i]) * 0.5;
      const top = v[v.length - 1];
      if (top > floor - 2) s += (top - floor + 2) * 3;
      if (s < bestS) { bestS = s; best = v; }
    }
    return best;
  }

  // spec: styles.js의 COMP 패턴 (dens 섹션별 밀도, cycle4 두 마디 교대, arp 분산화음, top3 위 세 음만)
  function comping(timeline, chordAt, sectionAt, meter, floorIn, finalHit, total, rng, spec) {
    const out = [];
    let prev = null, pushed = false, held = null;
    const DENS = { intro: 0.5, head: 0.35, solo: 0.75, headout: 0.45 };
    const baseVel = spec.vel ?? 0.45;
    const hitChord = (t, dur, ch, vel, arp) => {
      let v = chooseVoicing(ch, prev, floorIn(t, t + dur));
      if (!v) return;
      prev = v;
      if (spec.top3) v = v.slice(1);
      v.forEach((p, k) => {
        // 분산화음은 아래 음부터 8분음표로 하나씩
        const at = arp ? t + k * 0.5 : t;
        if (at >= t + dur - 0.1) return;
        out.push({ part: 'comp', pitch: p, start: at, dur: arp ? dur - k * 0.5 : dur, vel: clamp(vel + rng.range(-0.03, 0.03), 0.15, 0.9) });
      });
    };
    // 재즈는 마디마다 새로 고르고, 그루브 스타일은 두 마디씩 같은 패턴을 반복한다
    const choose = (set, density, bar) => {
      if (spec.dens) return pickPattern(set, density, rng);
      if (!held || bar % 2 === 0 || held.set !== set) held = { set, pat: pickPattern(set, null, rng) };
      return held.pat;
    };
    for (let B = 0, bar = 0; B < finalHit - EPS; B += meter, bar++) {
      const density = spec.dens ? DENS[sectionAt(B).kind] ?? 0.5 : null;
      const inBar = timeline.filter((c) => c.start < B + meter - EPS && c.start + c.dur > B + EPS);
      const starts = inBar.map((c) => Math.max(c.start, B) - B);
      const hits = [];
      const addHits = (pat, base) => { for (const h of pat.hits) hits.push({ t: base + h[0], d: h[1], anticip: !!h[2], arp: !!pat.arp }); };
      if (inBar.length === 1) {
        if (meter === 4 && spec.cycle4) addHits({ hits: spec.cycle4[bar % spec.cycle4.length] }, B);
        else addHits(choose(meter === 4 ? spec.full4 : spec.full3, density, bar), B);
      } else if (meter === 4 && starts.every((x) => x === 0 || x === 2)) {
        for (const half of [0, 2]) addHits(pickPattern(spec.half4, density, rng), B + half);
      } else {
        for (const x of starts) hits.push({ t: B + x, d: 0.9, anticip: false, arp: false });
      }

      const skipDownbeat = pushed;
      pushed = false;
      for (const h of hits) {
        const { t } = h;
        if (skipDownbeat && Math.abs(t - B) < EPS) continue;
        if (t >= finalHit - 0.25) continue;
        const ch = h.anticip ? chordAt(t + 0.55) : chordAt(t);
        let dur = Math.min(h.d, finalHit - t - 0.05);
        if (!h.anticip) dur = Math.min(dur, ch.start + ch.dur - t - 0.05);
        if (dur <= 0.1) continue;
        if (h.anticip && B + meter - t <= 0.5 + EPS) pushed = true;
        hitChord(t, dur, ch, (h.anticip ? baseVel + 0.11 : baseVel) + rng.range(-0.05, 0.07), h.arp);
      }
    }
    hitChord(finalHit, total - finalHit - 0.3, timeline[timeline.length - 1], baseVel + 0.1, false);
    return out;
  }

  // ---------- 베이스 ----------

  function bassLine(timeline, meter, feelAt, finalHit, total, rng) {
    const LO = 31, HI = 52; // G1 ~ E3
    const units = [];
    for (const c of timeline) {
      let t = c.start;
      const end = c.start + c.dur;
      while (t < end - EPS) {
        const barEnd = (Math.floor(t / meter + EPS) + 1) * meter;
        const e = Math.min(end, barEnd);
        units.push({ ch: c, start: t, dur: e - t, first: Math.abs(t - c.start) < EPS });
        t = e;
      }
    }
    // 각 단위의 첫 음(정박)을 먼저 정한다
    for (const u of units) {
      const tones = TYPES[u.ch.type].tones;
      u.pc = u.first ? u.ch.root : mod12(u.ch.root + rng.weighted([0, tones[2] ?? 7, tones[1]], [0.5, 0.3, 0.2]));
    }
    const out = [];
    const add = (pitch, start, dur, vel, tri) => out.push({ part: 'bass', pitch, start, dur, vel: clamp(vel, 0.2, 0.95), tri });
    let cur = 38;
    const fit = (p) => {
      while (p > HI) p -= 12;
      while (p < LO) p += 12;
      return p;
    };
    for (let i = 0; i < units.length; i++) {
      const u = units[i], nu = units[i + 1];
      if (u.start >= finalHit - EPS) break;
      const feel = feelAt(u.start);
      const ch = u.ch;
      const n = Math.max(1, Math.round(u.dur));
      const first = placeNear(u.pc, cur, LO, HI);
      const target = nu ? placeNear(nu.pc, first, LO, HI) : null;
      const approach = (prevP) => {
        if (target == null) return prevP;
        const from = prevP < target ? -1 : 1;
        const opts = [target + from, target - from, fit(target + 7), scaleStep(target, from, nu.ch)];
        const w = [0.42, 0.18, 0.22, 0.18];
        for (let k = 0; k < opts.length; k++) if (opts[k] === prevP || opts[k] < LO || opts[k] > HI) w[k] = 0;
        return rng.weighted(opts, w);
      };
      const accent = isInt(u.start / meter) ? 0.05 : 0;

      if (feel === 'two') {
        if (n >= 4) {
          add(first, u.start, 1.9, 0.8 + accent);
          const second = nu && rng.chance(0.5) ? approach(first) : fit(first + (rng.chance(0.5) ? 7 : -5));
          if (rng.chance(0.22)) add(second, u.start + 1.5, 0.35, 0.45);
          add(second, u.start + 2, 1.9, 0.76);
          cur = second;
        } else if (n === 3) {
          if (nu && rng.chance(0.5)) {
            add(first, u.start, 1.9, 0.8 + accent);
            const a = approach(first);
            add(a, u.start + 2, 0.9, 0.72);
            cur = a;
          } else {
            add(first, u.start, 2.8, 0.8 + accent);
            cur = first;
          }
        } else {
          add(first, u.start, n - 0.1, 0.8 + accent);
          cur = first;
        }
        continue;
      }

      // 워킹: 근음 → 경과음들 → 다음 코드로 접근
      const seq = [first];
      if (n >= 2) {
        let dir = target == null ? 1 : Math.sign(target - first) || (rng.chance(0.5) ? 1 : -1);
        if (target != null && Math.abs(target - first) <= 2 && rng.chance(0.6)) dir = first < 44 ? 1 : -1;
        const style = rng.weighted(['scale', 'arp', 'mix'], [0.4, 0.3, 0.3]);
        let p = first;
        for (let k = 1; k < n - 1; k++) {
          const useArp = style === 'arp' || (style === 'mix' && k === 1);
          if (useArp) {
            const tones = chordTonesAbs(ch, p + (dir > 0 ? 1 : -7), p + (dir > 0 ? 7 : -1));
            p = tones.length ? (dir > 0 ? tones[0] : tones[tones.length - 1]) : scaleStep(p, dir, ch);
          } else p = scaleStep(p, dir, ch);
          if (p > HI || p < LO) { dir = -dir; p = fit(p); }
          seq.push(p);
        }
        seq.push(target == null ? scaleStep(p, dir, ch) : approach(seq[seq.length - 1]));
      }
      for (let k = 0; k < seq.length; k++) {
        const t = u.start + k;
        if (t >= finalHit - EPS) break;
        add(seq[k], t, 0.92, 0.74 + (k === 0 ? accent : 0) + rng.range(-0.04, 0.05));
        // 가끔 셋잇단 데드노트로 '스킵'을 넣는다
        if (k < seq.length - 1 && rng.chance(0.07)) add(seq[k + 1], t + 2 / 3, 0.2, 0.32, true);
      }
      cur = seq[seq.length - 1];
    }
    const lastCh = timeline[timeline.length - 1];
    add(placeNear(lastCh.root, cur, LO + 2, HI - 5), finalHit, total - finalHit - 0.2, 0.85);
    return out;
  }

  // 패턴 베이스 (발라드·보사노바·R&B·로파이·펑크). 토큰 뜻은 styles.js 참고
  function grooveBass(timeline, meter, spec, chordAt, finalHit, total, rng, range) {
    const [LO, HI] = range;
    const out = [];
    let cur = Math.round((LO + HI) / 2);
    let held = null;
    const add = (pitch, start, dur, vel) => {
      if (start >= finalHit - EPS) return;
      out.push({ part: 'bass', pitch, start, dur: Math.max(0.05, Math.min(dur, finalHit - start - 0.02)), vel: clamp(vel, 0.15, 0.95) });
    };
    const fifth = (rootP) => (rootP + 7 <= HI ? rootP + 7 : rootP - 5);
    const fold = (p) => {
      while (p > HI + 2) p -= 12;
      while (p < LO) p += 12;
      return p;
    };
    const resolve = (tok, ch, rootP, prevP, next) => {
      const T = TYPES[ch.type];
      if (tok === 'R') return rootP;
      if (tok === 'O') return rootP + 12;
      if (tok === '5') return fifth(rootP);
      if (tok === '3') return fold(rootP + T.tones[1]);
      if (tok === '7') return fold(rootP + (T.tones[3] ?? 10));
      if (tok === 'X') return prevP;
      // A·S: 다음 코드 근음으로 접근 (같은 코드가 이어지면 5도)
      if (!next || next.root === ch.root) return tok === 'A' ? fifth(rootP) : rootP;
      const tgt = placeNear(next.root, prevP, LO, HI);
      const from = prevP < tgt ? -1 : 1;
      return tok === 'A' ? tgt + from : scaleStep(tgt, from, next);
    };
    const play = (pat, ch, base, next, len) => {
      const rootP = placeNear(ch.root, cur, LO, HI);
      let prevP = rootP;
      for (const [x, tok, d] of pat.notes) {
        if (x >= len - EPS) continue;
        const p = resolve(tok, ch, rootP, prevP, next);
        const ghost = tok === 'X';
        add(p, base + x, ghost ? 0.08 : Math.min(d, len - x - 0.02), ghost ? 0.3 : (x === 0 ? 0.84 : tok === 'O' ? 0.8 : 0.7) + rng.range(-0.05, 0.05));
        prevP = p;
      }
      cur = rootP;
    };
    for (let B = 0, bar = 0; B < finalHit - EPS; B += meter, bar++) {
      const inBar = timeline.filter((c) => c.start < B + meter - EPS && c.start + c.dur > B + EPS);
      const starts = inBar.map((c) => Math.max(c.start, B) - B);
      if (inBar.length === 1) {
        const set = meter === 4 ? spec.full4 : spec.full3;
        // 그루브는 네 마디 정도 같은 패턴을 유지한다
        if (!held || bar % 4 === 0 || held.set !== set) held = { set, pat: rng.weighted(set, set.map((x) => x.w)) };
        play(held.pat, inBar[0], B, chordAt(B + meter + EPS), meter);
      } else if (meter === 4 && starts.every((x) => x === 0 || x === 2)) {
        for (const half of [0, 2]) play(rng.weighted(spec.half4, spec.half4.map((x) => x.w)), chordAt(B + half + EPS), B + half, chordAt(B + half + 2 + EPS), 2);
      } else {
        inBar.forEach((c, k) => {
          const s0 = B + starts[k];
          const e0 = k + 1 < inBar.length ? B + starts[k + 1] : B + meter;
          const rootP = placeNear(c.root, cur, LO, HI);
          add(rootP, s0, e0 - s0 - 0.05, 0.8);
          cur = rootP;
        });
      }
    }
    const lastCh = timeline[timeline.length - 1];
    out.push({ part: 'bass', pitch: placeNear(lastCh.root, cur, LO, HI), start: finalHit, dur: total - finalHit - 0.2, vel: 0.85 });
    return out;
  }

  // ---------- 드럼 ----------

  const GM = { ride: 51, hat: 44, kick: 36, snare: 38, crash: 49, rim: 37, brush: 38, ohat: 46, pop: 0 };

  function drumPart(meter, sections, sectionAt, finalHit, total, rng, busyMul = 1) {
    const out = [];
    const add = (drum, start, vel, tri) => {
      if (start >= finalHit - EPS) return;
      out.push({ part: 'drums', drum, pitch: GM[drum], start, dur: 0.25, vel: clamp(vel + rng.range(-0.04, 0.04), 0.1, 1), tri });
    };
    const fillBars = new Set();
    for (const s of sections) {
      for (let b = 0; b < s.bars; b++) {
        const B = s.start + b * meter;
        if ((b + 1) % 8 === 0 || b === s.bars - 1) fillBars.add(B);
      }
    }
    const lastBar = Math.floor((finalHit - EPS) / meter) * meter;
    for (let B = 0; B < finalHit - EPS; B += meter) {
      const kind = sectionAt(B).kind;
      const busy = (kind === 'solo' ? 1 : kind === 'intro' ? 0.3 : 0.5) * busyMul;
      const fill = fillBars.has(B) || B === lastBar;
      const ride = meter === 4 ? [[0, 0.55], [1, 0.75], [1.5, 0.42], [2, 0.55], [3, 0.75], [3.5, 0.42]] : [[0, 0.62], [1, 0.52], [1.5, 0.4], [2, 0.66]];
      for (const [x, v] of ride) {
        if (fill && x >= meter - 1) continue;
        add('ride', B + x, v);
      }
      for (const x of meter === 4 ? [1, 3] : [1, 2]) add('hat', B + x, 0.5);
      if (kind !== 'intro') for (let x = 0; x < meter; x++) add('kick', B + x, 0.14);
      // 스네어 컴핑
      for (let x = 0.5; x < meter - (fill ? 1 : 0); x += 1) if (rng.chance(0.05 + 0.12 * busy)) add('snare', B + x, rng.range(0.22, 0.42));
      if (kind === 'solo' && rng.chance(0.15)) add('kick', B + rng.pick([1.5, 2.5, 3.5].filter((x) => x < meter)), 0.5);
      if (fill) {
        const f = B + meter - 1;
        add('snare', f, 0.4, true);
        add('snare', f + 1 / 3, 0.5, true);
        add('snare', f + 2 / 3, 0.66, true);
        if (rng.chance(0.5)) add('kick', f + 2 / 3, 0.45, true);
      }
      if (fill && B + meter < finalHit - EPS) {
        add('crash', B + meter, 0.7);
        add('kick', B + meter, 0.5);
      }
    }
    // 피날레
    out.push({ part: 'drums', drum: 'crash', pitch: GM.crash, start: finalHit, dur: 2, vel: 0.95 });
    out.push({ part: 'drums', drum: 'kick', pitch: GM.kick, start: finalHit, dur: 0.5, vel: 0.75 });
    // 겹치는 라이드는 크래시에 양보
    const crashes = new Set(out.filter((n) => n.drum === 'crash').map((n) => n.start.toFixed(3)));
    return out.filter((n) => !(n.drum === 'ride' && crashes.has(n.start.toFixed(3))));
  }

  // 패턴 드럼 (발라드 브러시·보사노바·R&B·로파이·펑크)
  function grooveDrums(meter, spec, sections, sectionAt, finalHit, total, rng) {
    const out = [];
    const add = (drum, start, vel, dur = 0.25) => {
      if (start >= finalHit - EPS) return;
      out.push({ part: 'drums', drum, pitch: drum === 'hat' ? 42 : GM[drum], start, dur, vel: clamp(vel + rng.range(-0.04, 0.04), 0.05, 1) });
    };
    const fillBars = new Set();
    for (const s of sections) {
      for (let b = 0; b < s.bars; b++) if ((b + 1) % 8 === 0 || b === s.bars - 1) fillBars.add(s.start + b * meter);
    }
    const lastBar = Math.floor((finalHit - EPS) / meter) * meter;
    const bars = meter === 4 ? spec.bars4 : spec.bars3;
    let pat = null;
    for (let B = 0, bar = 0; B < finalHit - EPS; B += meter, bar++) {
      const kind = sectionAt(B).kind;
      if (spec.cycle) pat = bars[bar % bars.length];
      else if (!pat || bar % 4 === 0) pat = rng.weighted(bars, bars.map((_, i) => (i === 0 ? 2 : 1)));
      const fill = spec.fill !== 'none' && (fillBars.has(B) || B === lastBar);
      const fillFrom = !fill ? meter : spec.fill === 'snare16' ? meter - 1 : meter - 0.5;
      const soft = kind === 'intro' ? 0.8 : 1;
      for (const [drum, hits] of Object.entries(pat)) {
        for (const h of hits) {
          if (h[0] >= fillFrom - EPS && drum !== 'kick') continue;
          const lag = drum === 'snare' && spec.laidBack ? spec.laidBack : 0;
          add(drum, B + h[0] + lag, h[1] * soft, h[2] ?? 0.25);
        }
      }
      if (fill && spec.fill === 'snare16') for (let k = 0; k < 4; k++) add('snare', B + meter - 1 + k * 0.25, 0.32 + k * 0.13);
      if (fill && spec.fill === 'soft') add('snare', B + meter - 0.5, 0.45);
      if (fill && B + meter < finalHit - EPS) add('crash', B + meter, spec.crash ?? 0.6, 2);
      // 로파이: 바이닐 잡음
      if (spec.pops) for (let k = 0; k < 4; k++) if (rng.chance(0.55)) add('pop', B + rng.range(0, meter), rng.range(0.2, 0.7), 0.02);
    }
    out.push({ part: 'drums', drum: 'crash', pitch: GM.crash, start: finalHit, dur: 2, vel: spec.crash ?? 0.8 });
    out.push({ part: 'drums', drum: 'kick', pitch: GM.kick, start: finalHit, dur: 0.5, vel: 0.75 });
    return out;
  }

  // ---------- 스윙과 사람 냄새 ----------

  // unit 0.5면 8분음표 스윙, 0.25면 16분음표 스윙
  function swingTime(t, r, unit) {
    const cell = unit * 2;
    const base = Math.floor(t / cell + EPS) * cell;
    const x = (t - base) / cell;
    if (Math.abs(x * 4 - Math.round(x * 4)) > 0.02) return t; // 셋잇단 등은 그대로
    const y = x <= 0.5 ? x * (r / 0.5) : r + (x - 0.5) * ((1 - r) / 0.5);
    return base + y * cell;
  }

  // 동시 화음을 통째로 줄이며 각 마디 첫 반주와 엔딩은 보존한다.
  function thinComp(notes, meter, finalHit, opts) {
    const density = opts.density ?? 1;
    if (density >= 1) return notes;
    const rng = makeRng(opts.seed * 71 + 7);
    const keep = new Set(), bars = new Set(), seen = new Set();
    const attacks = notes.filter(n => n.part === 'comp').map(n => n.start).sort((a, b) => a - b);
    for (const t of attacks) {
      if (seen.has(t)) continue;
      const bar = Math.floor(t / meter);
      if (!bars.has(bar) || t >= finalHit - EPS || rng.chance(density)) keep.add(t);
      seen.add(t);
      bars.add(bar);
    }
    return notes.filter(n => n.part !== 'comp' || keep.has(n.start));
  }

  function applyFeel(notes, ratio, rng, unit, opts = {}) {
    const human = opts.humanize ?? 1;
    for (const n of notes) {
      const keep = n.part === 'melody' ? opts.rhythm || 0 : 0;
      if (!n.tri) {
        const amount = 0.5 + (ratio - 0.5) * (1 - keep);
        const s = swingTime(n.start, amount, unit);
        const e = swingTime(n.start + n.dur, amount, unit);
        n.start = s;
        n.dur = Math.max(0.05, e - s);
      }
      const lag = n.part === 'melody' ? 0.012 : n.part === 'bass' ? -0.004 : 0;
      const jitter = lag + rng.gauss(n.part === 'drums' ? 0.004 : 0.007);
      n.start = Math.max(0, n.start + jitter * human * (1 - keep) + keep * (n.timingOffset || 0));
      n.vel = clamp(n.vel + human * rng.gauss(0.03), 0.08, 1);
    }
    return notes;
  }

  // ---------- 전체 편곡 ----------

  const BASS_RANGE = { upright: [31, 52], electric: [28, 46], sub: [28, 43] };

  function arrange(song, opts) {
    const o = { ...DEFAULTS, ...opts };
    const S = JZ.STYLES[o.style] || JZ.STYLES.swing;
    const P = JZ.STYLE_PATTERNS;
    const rng = makeRng((o.seed * 7919 + 13) >>> 0);
    const meter = song.meter, N = song.bars;
    const level = { basic: 0, tension: 1, reharm: 2 }[o.harmony] ?? 1;
    const names = spelling(song.key);
    const bpm = Math.round(o.tempo || song.bpm || 120);

    // 멜로디가 너무 낮으면 한 옥타브 올려 반주와 겹치지 않게
    const pitches = song.melody.map((n) => n.pitch).sort((a, b) => a - b);
    const median = pitches.length ? pitches[pitches.length >> 1] : 72;
    const shift = median < 62 ? 12 : median > 86 ? -12 : 0;
    const melLo = (pitches[0] ?? 60) + shift, melHi = (pitches[pitches.length - 1] ?? 79) + shift;
    const range = { lo: clamp(melLo - 3, 58, 74), hi: 0, meter };
    range.hi = clamp(melHi + 5, range.lo + 15, 91);
    // R&B·펑크 런에 쓰는 블루지한 펜타토닉
    const pentaIv = song.key.mode === 'major' ? [0, 2, 3, 4, 7, 9] : [0, 3, 5, 6, 7, 10];
    range.penta = new Set(pentaIv.map((i) => mod12(song.key.tonic + i)));

    const headChords = JZ.applyOverrides(song, jazzify(song, level, rng, S));
    const timeline = [];
    const sections = [];
    let cursor = 0;
    const addSection = (name, kind, chords, bars) => {
      sections.push({ name, kind, start: cursor, bars });
      for (const c of chords) timeline.push({ ...c, start: c.start + cursor, kind });
      cursor += bars * meter;
    };

    if (S.intro === 'vamp') {
      // 그루브 스타일: 곡 첫 부분 코드를 반복하며 들어간다
      const ib = meter === 4 ? 2 : 4;
      const vamp = headChords
        .filter((c) => c.start < ib * meter - EPS)
        .map((c) => ({ ...c, dur: Math.min(c.dur, ib * meter - c.start), added: false }));
      addSection('인트로', 'intro', vamp, ib);
    } else {
      const intro = introChords(song.key, meter, level);
      addSection('인트로', 'intro', intro.chords, intro.bars);
    }
    const headStart = cursor;
    addSection('테마', 'head', headChords, N);
    let soloStart = null, soloBars = 0, outStart = headStart;
    // 긴 곡(40마디 넘게)은 솔로 뒤에 곡 전체를 반복하지 않고 마지막 8마디로 맺는다
    const outOffset = o.form === 'solo' && N > 40 ? (N - 8) * meter : 0;
    if (o.form === 'solo') {
      soloBars = N <= 32 ? N : 16;
      soloStart = cursor;
      const soloChords = headChords
        .filter((c) => c.start < soloBars * meter - EPS)
        .map((c) => ({ ...c, dur: Math.min(c.dur, soloBars * meter - c.start) }));
      addSection('즉흥 솔로', 'solo', soloChords, soloBars);
      outStart = cursor;
      if (outOffset) {
        const tail = headChords
          .filter((c) => c.start + c.dur > outOffset + EPS)
          .map((c) => ({ ...c, start: Math.max(c.start, outOffset) - outOffset, dur: c.start + c.dur - Math.max(c.start, outOffset) }));
        addSection('테마 끝부분', 'headout', tail, N - outOffset / meter);
      } else addSection('테마', 'headout', headChords, N);
    }
    const chordAt = makeChordAt(timeline);
    const sectionAt = (t) => {
      let s = sections[0];
      for (const x of sections) if (x.start <= t + EPS) s = x;
      return s;
    };

    // 멜로디
    const melody = [];
    const append = (notes) => { for (const n of notes) melody.push(n); };
    const headLevel = o.form === 'solo' ? o.impro * 0.7 : o.impro;
    append(varyMelody(song.melody, headStart, shift, chordAt, song.key, headLevel, range, rng, S.orn, o));
    if (o.form === 'solo') {
      const motifs = motifsFrom(song.melody.map((n) => ({ ...n, pitch: n.pitch + shift })));
      append(improvise(soloStart, soloStart + soloBars * meter, chordAt, range, clamp(o.impro, 0.2, 1), motifs, rng, S.solo));
      const outMel = song.melody.filter((n) => n.start >= outOffset - EPS).map((n) => ({ ...n, start: n.start - outOffset }));
      append(varyMelody(outMel, outStart, shift, chordAt, song.key, Math.min(1, o.impro * 0.9), range, rng, S.orn, o));
    }

    // 엔딩: 마지막 멜로디 음에 모두 같이 떨어진다
    const lastChord = timeline[timeline.length - 1];
    const lastMel = melody[melody.length - 1];
    const finalHit = Math.max(lastChord.start - 0.5, lastMel ? Math.round(lastMel.start * 2) / 2 : lastChord.start);
    let total = Math.ceil(finalHit + meter + 1);
    lastChord.dur = total - lastChord.start;
    lastChord.type = !lastChord.locked && fam(lastChord.type) === 'maj' && level > 0 ? '69' : lastChord.type;
    sections.push({ name: '엔딩', kind: 'ending', start: Math.floor(finalHit / meter) * meter, bars: 1 });
    if (lastMel) lastMel.dur = Math.max(lastMel.dur, total - lastMel.start - 0.4);

    // 반주
    const floorByBeat = [];
    for (const n of melody) {
      for (let b = Math.floor(n.start); b < Math.ceil(n.start + n.dur); b++) floorByBeat[b] = Math.min(floorByBeat[b] ?? 999, n.pitch);
    }
    const floorIn = (t0, t1) => {
      let f = 999;
      for (let b = Math.floor(t0); b < Math.ceil(t1); b++) f = Math.min(f, floorByBeat[b] ?? 999);
      return f;
    };
    const feelAt = (t) => {
      if (S.bass === 'walk' || o.bass === 'walk') return 'walk';
      if (o.bass === 'two') return 'two';
      const k = sectionAt(t).kind;
      if (k === 'intro') return 'two';
      if (k === 'head') return o.form === 'solo' ? 'two' : 'walk';
      return 'walk';
    };
    const playSections = sections.filter((s) => s.kind !== 'ending');
    const comp = comping(timeline, chordAt, sectionAt, meter, floorIn, finalHit, total, rng, P.COMP[S.comp]);
    const bass = S.bass === 'jazz' || S.bass === 'walk'
      ? bassLine(timeline, meter, feelAt, finalHit, total, rng)
      : grooveBass(timeline, meter, P.BASS[S.bass], chordAt, finalHit, total, rng, BASS_RANGE[S.sound.bass] || BASS_RANGE.upright);
    const drums = S.drums === 'swing'
      ? drumPart(meter, playSections, sectionAt, finalHit, total, rng, S.busy || 1)
      : grooveDrums(meter, P.DRUMS[S.drums], playSections, sectionAt, finalHit, total, rng);

    // 8분 스윙은 템포가 빠를수록 얕아진다
    const r = 0.5 + clamp(o.swing, 0, 1) * 0.25;
    const ratio = S.feel === 0.5 ? 0.5 + (r - 0.5) * clamp((280 - bpm) / 160, 0.35, 1) : r;
    const notes = applyFeel([...melody, ...thinComp(comp, meter, finalHit, o), ...bass, ...drums], ratio, rng, S.feel, o).sort((a, b) => a.start - b.start);
    // 지속음과 연주 타이밍 보정까지 반영한 하나의 끝점을 화면·재생·저장이 공유한다.
    for (const n of notes) total = Math.max(total, n.start + n.dur);
    lastChord.dur = total - lastChord.start;

    return {
      name: song.name,
      style: o.style,
      sound: S.sound,
      fx: S.fx || null,
      bpm,
      meter,
      total,
      key: song.key,
      swingRatio: ratio,
      sections,
      chords: timeline.map((c) => ({ start: c.start, dur: c.dur, root: c.root, type: c.type, symbol: chordSymbol(c, names), added: !!c.added })),
      notes,
      melodyShift: shift,
      headStart,
      outStart: o.form === 'solo' ? outStart : null,
      outOffset,
    };
  }

  // 피아노 솔로 편곡(piano.js) 등 다른 모듈이 쓰는 내부 도구
  const ARR = {
    jazzify, introChords, makeChordAt, melodyIn, clash, fam, fitType,
    chordTonesAbs, inScale, scaleStep, nearestChordTone, chooseNext, line,
    varyMelody, motifsFrom, improvise, voicingsFor, chooseVoicing, swingTime, applyFeel, thinComp,
  };

  Object.assign(JZ, { arrange, jazzify, ARRANGE_DEFAULTS: DEFAULTS, GM, ARR });
})(typeof window !== 'undefined' ? window : globalThis);
