// 밴드 반주 파트. 스타일 패턴을 컴핑·베이스·드럼 음표로 변환한다.
(function (root) {
  const JZ = root.JZ;
  const { TYPES, mod12, placeNear } = JZ;
  const { chordTonesAbs, scaleStep } = JZ.ARR;
  const EPS = 1e-6;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const isInt = (t) => Math.abs(t - Math.round(t)) < 1e-3;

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

  Object.assign(JZ.ARR, { pickPattern, voicingsFor, chooseVoicing, comping, bassLine, grooveBass, drumPart, grooveDrums });
  JZ.GM = GM;
})(typeof window !== 'undefined' ? window : globalThis);
