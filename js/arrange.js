// 곡 모델 → 스타일별 편곡.
// 인트로 → 테마(멜로디 변주) → 즉흥 솔로 → 테마 → 엔딩 구성으로
// 멜로디, 컴핑, 베이스, 드럼을 만든다. 스타일 정의는 styles.js. 시간 단위는 박.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});
  const { TYPES, mod12, makeRng, spelling, chordSymbol } = JZ;

  const EPS = 1e-6;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const isInt = (t) => Math.abs(t - Math.round(t)) < 1e-3;
  const {
    jazzify, introChords, makeChordAt, fam, chordTonesAbs, inScale, scaleStep, nearestChordTone,
    comping, bassLine, grooveBass, drumPart, grooveDrums,
  } = JZ.ARR;

  const DEFAULTS = { style: 'swing', swing: 0.6, impro: 0.55, harmony: 'tension', bass: 'auto', form: 'solo', seed: 1, tempo: null };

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
      // 당겨 치거나 앞꾸밈을 붙여도 해당 원음의 트랙과 악기로 연주한다.
      const { track, program, bank } = mel[i];
      const source = opts.tracked ? { track, program, bank } : null;
      const emit = note => out.push({ part: 'melody', ...source, ...note });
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
        for (const f of fill) emit(f);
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
            for (const f of fill) emit(f);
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

  // 베이스 선율의 음역은 패턴에 맞춘다. 실제 악기 배정은 편성과 파트 설정이 결정한다.
  const BASS_RANGE = { ballad: [31, 52], bossa: [31, 52], lofi: [28, 43] };

  function arrange(song, opts) {
    const mode = opts?.mode || (song.midiTracks ? 'original' : 'band');
    const style = opts?.style ?? (song.midiTracks ? 'plain' : DEFAULTS.style);
    if (mode === 'piano') return JZ.arrangePiano(song, { ...opts, style });
    const S = JZ.ENSEMBLE_STYLES[style] || JZ.STYLES.swing;
    const o = { ...DEFAULTS, swing: S.swing, form: S.form, harmony: S.harmony, ...opts, mode, style };
    o.tracked = !!song.midiTracks || o.mode !== 'band';
    const players = o.tracked ? JZ.ARR.planEnsemble(song, mode) : null;
    const P = JZ.STYLE_PATTERNS;
    const rng = makeRng((o.seed * 7919 + 13) >>> 0);
    const meter = song.meter, N = song.bars;
    const level = { basic: 0, tension: 1, reharm: 2 }[o.harmony] ?? 1;
    const names = spelling(song.key);
    const bpm = Math.round(o.tempo || song.bpm || 120);

    // 멜로디가 너무 낮으면 한 옥타브 올려 반주와 겹치지 않게
    const pitches = song.melody.map((n) => n.pitch).sort((a, b) => a - b);
    const median = pitches.length ? pitches[pitches.length >> 1] : 72;
    const shift = song.midiTracks || o.mode === 'original' ? 0 : median < 62 ? 12 : median > 86 ? -12 : 0;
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

    // 반주할 파트가 없는 독주 MIDI에는 빈 인트로를 붙이지 않는다.
    const introEnabled = style !== 'plain' && (!players || players.section.size || players.canOrchestrate);
    if (introEnabled && S.intro === 'vamp') {
      // 그루브 스타일: 곡 첫 부분 코드를 반복하며 들어간다
      const ib = meter === 4 ? 2 : 4;
      const vamp = headChords
        .filter((c) => c.start < ib * meter - EPS)
        .map((c) => ({ ...c, dur: Math.min(c.dur, ib * meter - c.start), added: false }));
      addSection('인트로', 'intro', vamp, ib);
    } else if (introEnabled) {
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

    const playSections = sections.filter((s) => s.kind !== 'ending');
    function rhythmSection() {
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
      const comp = comping(timeline, chordAt, sectionAt, meter, floorIn, finalHit, total, rng, P.COMP[S.comp]);
      const bass = S.bass === 'jazz' || S.bass === 'walk'
        ? bassLine(timeline, meter, feelAt, finalHit, total, rng)
        : grooveBass(timeline, meter, P.BASS[S.bass], chordAt, finalHit, total, rng, BASS_RANGE[S.bass] || [28, 46]);
      const drums = S.drums === 'swing'
        ? drumPart(meter, playSections, sectionAt, finalHit, total, rng, S.busy || 1)
        : grooveDrums(meter, P.DRUMS[S.drums], playSections, sectionAt, finalHit, total, rng);
      return [...thinComp(comp, meter, finalHit, o), ...bass, ...drums];
    }
    // 기본 연주에서 빈자리가 없으면 음표와 미세 타이밍은 그대로 두고 악기만 교체한다.
    const fillParts = mode === 'band' && (!players || players.tracks.some(t => t.source == null));
    const rhythm = style !== 'plain' || fillParts ? rhythmSection() : [];

    // 8분 스윙은 템포가 빠를수록 얕아진다
    const r = 0.5 + clamp(o.swing, 0, 1) * 0.25;
    const ratio = S.feel === 0.5 ? 0.5 + (r - 0.5) * clamp((280 - bpm) / 160, 0.35, 1) : r;
    // 리드시트에는 스윙과 미세 타이밍을 입히기 전 선율을 기록한다.
    const score = { total, notes: melody.map(({ part, pitch, start, dur }) => ({ part, pitch, start, dur })) };
    const parts = players
      ? JZ.ARR.ensemble(song, o, players, { melody, rhythm, playSections, outOffset, timeline, chordAt })
      : { notes: [...melody, ...rhythm] };
    const notes = applyFeel(parts.notes, ratio, rng, S.feel, o).sort((a, b) => a.start - b.start);
    const controls = parts.controls?.map(c => {
      const beat = swingTime(c.beat, ratio, S.feel);
      return { ...c, beat, time: beat * 60 / bpm };
    });
    // 지속음과 연주 타이밍 보정까지 반영한 하나의 끝점을 화면·재생·저장이 공유한다.
    for (const n of notes) total = Math.max(total, n.start + n.dur);
    lastChord.dur = total - lastChord.start;

    return {
      name: song.name,
      style: o.style,
      score,
      sound: JZ.BAND_SOUND,
      fx: S.fx || null,
      ...(parts.tracks && { tracks: parts.tracks, ensemble: o.mode }),
      ...(song.midiTracks && { setKey: 'gs' }),
      ...(controls?.length && { controls }),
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

  Object.assign(JZ.ARR, { chooseNext, line, varyMelody, motifsFrom, improvise, swingTime, applyFeel, thinComp });
  Object.assign(JZ, { arrange, ARRANGE_DEFAULTS: DEFAULTS });
})(typeof window !== 'undefined' ? window : globalThis);
