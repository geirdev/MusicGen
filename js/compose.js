// 오리지널 곡 작곡: 분위기·조성·박자·길이를 받아 멜로디와 코드 진행을 새로 만든다.
// 결과는 analyze()와 같은 곡 모델이라 arrange()·arrangePiano()에 그대로 넣을 수 있다. 시간 단위는 박.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});
  const { mod12, makeRng, BASE } = JZ;

  const MOODS = {
    bright:   { name: '밝게',      blurb: '경쾌한 장조 팝',      mode: 'major', tempo: [104, 128] },
    calm:     { name: '잔잔하게',  blurb: '느리고 따뜻하게',     mode: 'major', tempo: [66, 84] },
    sad:      { name: '슬프게',    blurb: '단조 발라드',         mode: 'minor', tempo: [64, 82] },
    exciting: { name: '신나게',    blurb: '빠르고 리드미컬하게', mode: 'major', tempo: [124, 148] },
    dreamy:   { name: '몽환적으로', blurb: '느슨하고 신비롭게',  mode: 'major', tempo: [70, 90] },
    jazzy:    { name: '재즈풍',    blurb: 'ii–V가 흐르는 스윙',  mode: 'major', tempo: [100, 140] },
  };

  // 분위기별 성격: 리듬 밀도 비율, 도약 크기, 못갖춘마디(픽업)·당겨치기 확률
  const CHAR = {
    bright:   { rhythm: { sparse: 0.6, medium: 3, busy: 1.5, sync: 1 },     steps: [0.55, 0.25, 0.1, 0.1],  pickup: 0.4,  antic: 0.15, appog: 0 },
    calm:     { rhythm: { sparse: 3, medium: 2, busy: 0.2, sync: 0.3 },   steps: [0.6, 0.25, 0.08, 0.07], pickup: 0.25, antic: 0.05, appog: 0.2 },
    sad:      { rhythm: { sparse: 2.5, medium: 2.5, busy: 0.4, sync: 0.5 }, steps: [0.6, 0.25, 0.1, 0.05], pickup: 0.3,  antic: 0.05, appog: 0.6 },
    exciting: { rhythm: { sparse: 0, medium: 2, busy: 2.5, sync: 2 },   steps: [0.5, 0.25, 0.1, 0.15],  pickup: 0.5,  antic: 0.3,  appog: 0 },
    dreamy:   { rhythm: { sparse: 3.5, medium: 1.5, busy: 0, sync: 0.8 }, steps: [0.35, 0.3, 0.25, 0.1],  pickup: 0.2,  antic: 0.05, appog: 0.15 },
    jazzy:    { rhythm: { sparse: 0, medium: 2, busy: 3, sync: 2 },     steps: [0.6, 0.25, 0.1, 0.05],  pickup: 0.5,  antic: 0.35, appog: 0 },
  };

  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const MINOR = [0, 2, 3, 5, 7, 8, 10];
  // 부르기 좋은 조
  const KEYS = { major: [0, 2, 5, 7, 10, 3, 9], minor: [9, 4, 2, 7, 0] };

  // 로마 숫자 → [으뜸음에서 근음까지 반음, 기본 성질]
  const RN = {
    I: [0, 'maj'], ii: [2, 'min'], iii: [4, 'min'], IV: [5, 'maj'], V: [7, 'dom'], vi: [9, 'min'], vii: [11, 'hdim'],
    iv: [5, 'min'], bVII: [10, 'maj'], bVI: [8, 'maj'], I7: [0, 'dom'], II7: [2, 'dom'], III7: [4, 'dom'], VI7: [9, 'dom'],
    i: [0, 'min'], ii0: [2, 'hdim'], III: [3, 'maj'], v: [7, 'min'], VI: [8, 'maj'], VII: [10, 'maj'],
  };

  // 네 마디 진행 틀. A는 주제, B는 대비되는 브리지
  const PROG = {
    bright: {
      A: [['I', 'V', 'vi', 'IV'], ['I', 'vi', 'IV', 'V'], ['I', 'IV', 'vi', 'V'], ['I', 'iii', 'IV', 'V'], ['I', 'V', 'IV', 'V']],
      B: [['IV', 'V', 'iii', 'vi'], ['vi', 'iii', 'IV', 'V'], ['IV', 'I', 'IV', 'V'], ['ii', 'V', 'I', 'vi']],
    },
    calm: {
      A: [['I', 'V', 'vi', 'iii'], ['I', 'iii', 'IV', 'I'], ['I', 'vi', 'ii', 'V'], ['IV', 'I', 'V', 'vi'], ['I', 'V', 'vi', 'IV']],
      B: [['IV', 'I', 'IV', 'V'], ['vi', 'IV', 'I', 'V'], ['IV', 'iii', 'ii', 'V'], ['ii', 'iii', 'IV', 'V']],
    },
    sad: {
      A: [['i', 'VI', 'III', 'VII'], ['i', 'iv', 'VII', 'III'], ['i', 'VI', 'iv', 'V'], ['i', 'VII', 'VI', 'V'], ['i', 'iv', 'v', 'i']],
      B: [['VI', 'VII', 'III', 'i'], ['iv', 'v', 'VI', 'V'], ['III', 'VII', 'iv', 'V'], ['VI', 'iv', 'i', 'V']],
    },
    exciting: {
      A: [['I', 'V', 'vi', 'IV'], ['vi', 'IV', 'I', 'V'], ['I', 'IV', 'I', 'V'], ['I', 'bVII', 'IV', 'I']],
      B: [['IV', 'V', 'vi', 'vi'], ['vi', 'IV', 'V', 'V'], ['IV', 'iv', 'I', 'V'], ['ii', 'IV', 'V', 'V']],
    },
    dreamy: {
      A: [['I', 'IV', 'I', 'IV'], ['I', 'bVII', 'IV', 'I'], ['vi', 'IV', 'I', 'V'], ['IV', 'iii', 'ii', 'I'], ['I', 'iii', 'vi', 'IV']],
      B: [['IV', 'iv', 'I', 'vi'], ['bVI', 'bVII', 'I', 'I'], ['ii', 'iii', 'IV', 'V'], ['vi', 'iii', 'IV', 'V']],
    },
    jazzy: {
      A: [['I', 'vi', 'ii', 'V'], ['I', 'VI7', 'ii', 'V'], ['iii', 'vi', 'ii', 'V'], ['I', 'I7', 'IV', 'iv']],
      B: [['III7', 'III7', 'VI7', 'VI7'], ['II7', 'II7', 'V', 'V'], ['IV', 'iv', 'iii', 'VI7'], ['ii', 'V', 'I', 'vi']],
    },
  };

  // 한 마디 리듬 (음 길이, 음수는 쉼)
  const R4 = {
    sparse: [[2, 2], [3, 1], [1, 1, 2], [1.5, 0.5, 2], [2, 1, 1]],
    medium: [[1, 1, 1, 1], [1, 0.5, 0.5, 2], [0.5, 0.5, 1, 2], [1.5, 0.5, 1, 1], [1, 1, 2], [2, 0.5, 0.5, 1], [1, 0.5, 0.5, 1, 1]],
    busy: [[0.5, 0.5, 0.5, 0.5, 2], [0.5, 0.5, 0.5, 0.5, 1, 1], [1, 0.5, 0.5, 1, 1], [0.5, 0.5, 1, 0.5, 0.5, 1], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1]],
    sync: [[0.5, 1, 0.5, 2], [1.5, 1.5, 1], [0.5, 1, 1, 1.5], [1, 1.5, 1.5], [0.5, 0.5, 1, 1.5, 0.5]],
  };
  const R3 = {
    sparse: [[2, 1], [3], [1, 2], [1.5, 0.5, 1]],
    medium: [[1, 1, 1], [1, 0.5, 0.5, 1], [2, 0.5, 0.5], [0.5, 0.5, 1, 1]],
    busy: [[0.5, 0.5, 0.5, 0.5, 1], [0.5, 0.5, 1, 0.5, 0.5], [1, 0.5, 0.5, 0.5, 0.5]],
    sync: [[0.5, 1, 1.5], [1.5, 1.5], [0.5, 1.5, 1]],
  };
  // 프레이즈를 맺는 마디: 긴 음 + 숨쉬는 쉼
  const END4 = [[3, -1], [2, -2], [1, 2, -1], [2.5, -1.5]];
  const END3 = [[2, -1], [3], [1, 2]];

  // 제목 낱말
  const TITLE = {
    bright: [['햇살 가득한', '반짝이는', '노란', '상쾌한', '두근대는', '오렌지빛', '산뜻한'], ['아침', '골목길', '자전거', '소풍', '하늘', '정류장', '여름날', '운동화']],
    calm: [['고요한', '따뜻한', '느린', '포근한', '작은', '조용한', '노을빛'], ['오후', '찻잔', '창가', '숲길', '일요일', '편지', '정류장', '산책']],
    sad: [['비 오는', '지나간', '희미한', '차가운', '멀어진', '잊혀진', '마지막'], ['밤', '기억', '골목', '겨울', '인사', '거리', '편지', '계절']],
    exciting: [['달리는', '뜨거운', '빛나는', '한밤의', '신나는', '멈추지 않는', '두근두근'], ['도시', '파티', '질주', '불꽃', '리듬', '토요일', '여름']],
    dreamy: [['몽롱한', '푸른', '떠다니는', '별빛', '안개 낀', '투명한', '하얀'], ['꿈', '바다', '구름', '새벽', '정원', '달', '물결']],
    jazzy: [['느긋한', '블루', '한밤의', '늦은', '도시의', '스윙하는', '보랏빛'], ['카페', '라운지', '산책', '골목', '네온', '토요일 밤', '재즈바']],
  };

  // ---------- 음 도구 ----------

  const keyScale = (key) => (key.mode === 'major' ? MAJOR : MINOR).map((i) => mod12(key.tonic + i));

  // 코드에 맞춘 음계: 음계 밖 코드톤은 옆 음계음을 대신한다.
  // 장3도(이끈음 등)는 올린 음이라 아래 이웃을, 나머지(bVII 근음, iv의 3도 등)는 내린 음이라 위 이웃을 지운다
  function scaleSet(key, ch) {
    const set = new Set(keyScale(key));
    for (const iv of BASE[ch.q]) {
      const pc = mod12(ch.root + iv);
      if (set.has(pc)) continue;
      const raised = iv === 4 && (ch.q === 'maj' || ch.q === 'dom');
      set.delete(mod12(raised ? pc - 1 : pc + 1));
      set.add(pc);
    }
    return set;
  }

  // 센박에 착지할 음: 코드톤 (재즈풍은 7도·9도도 허용)
  function targetSet(ch, jazzy) {
    const set = new Set(BASE[ch.q].map((i) => mod12(ch.root + i)));
    if (jazzy) {
      set.add(mod12(ch.root + (ch.q === 'maj' ? 11 : 10)));
      if (ch.q !== 'hdim' && ch.q !== 'dim') set.add(mod12(ch.root + 2));
    }
    return set;
  }

  function snapScale(p, set) {
    if (set.has(mod12(p))) return p;
    for (let d = 1; d < 3; d++) {
      if (set.has(mod12(p - d))) return p - d;
      if (set.has(mod12(p + d))) return p + d;
    }
    return p;
  }

  function stepFrom(p, steps, set) {
    let q = snapScale(p, set);
    const dir = Math.sign(steps);
    for (let k = 0; k < Math.abs(steps); k++) {
      q += dir;
      let guard = 0;
      while (!set.has(mod12(q)) && guard++ < 3) q += dir;
    }
    return q;
  }

  // set 안에서 p에 가장 가까운 음. dir을 주면 그 방향 쪽을, avoid를 주면 그 음 반복을 피한다
  function nearestIn(p, set, avoidPc = null, dir = 0, avoid = null) {
    let best = p, bd = Infinity;
    for (let q = p - 7; q <= p + 7; q++) {
      if (!set.has(mod12(q))) continue;
      let d = Math.abs(q - p) + (avoidPc != null && mod12(q) === avoidPc ? 1.5 : 0);
      if (dir && Math.sign(q - p) === -dir) d += 1.5;
      if (avoid != null && q === avoid) d += 2.5;
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  // 음역 안에서 prev에 가장 가까운 으뜸음 (마지막 맺음이 음역 밖으로 튀지 않게)
  function tonicNear(prev, ctx) {
    let best = null;
    for (let q = ctx.lo - 2; q <= ctx.hi + 2; q++) {
      if (mod12(q) === ctx.key.tonic && (best === null || Math.abs(q - prev) < Math.abs(best - prev))) best = q;
    }
    return best ?? nearestIn(prev, new Set([ctx.key.tonic]));
  }

  // ---------- 화성 ----------

  // 프레이즈 끝 맺음: half = V에서 멈춤, auth = V→I로 완전히 끝냄
  function cadence(bars4, type, minor, meter, rng) {
    const out = bars4.map((b) => [...b]);
    const I = minor ? 'i' : 'I';
    if (type === 'half') {
      out[3] = ['V'];
      if (out[2].includes('V')) out[2] = [minor ? 'iv' : rng.pick(['IV', 'ii'])];
    } else if (type === 'auth') {
      out[3] = [I];
      if (meter === 4 && rng.chance(0.55)) out[2] = minor ? ['iv', 'V'] : [rng.pick(['ii', 'IV']), 'V'];
      else out[2] = ['V'];
      if (out[1].includes('V') && out[1].length === 1) out[1] = [minor ? 'VI' : 'vi'];
    }
    return out;
  }

  function progressionFor(mood, mode) {
    if (mode === 'minor') return PROG.sad;
    if (MOODS[mood].mode === 'minor') return PROG.calm; // 슬픈 분위기를 장조로 고른 경우
    return PROG[mood];
  }

  // ---------- 멜로디 ----------

  function pickRhythm(rng, ch, meter, cls) {
    const lib = meter === 3 ? R3 : R4;
    const c = cls || rng.weighted(Object.keys(ch.rhythm), Object.values(ch.rhythm));
    return { cls: c, rhythm: [...rng.pick(lib[c])] };
  }

  // 윤곽: 첫 음 기준 음계 몇 칸 위·아래인가. 도약 뒤에는 반대로 한 걸음 돌아온다
  function genContour(rng, n, shape, steps) {
    const c = [0];
    let cur = 0, last = 0;
    for (let i = 1; i < n; i++) {
      const firstHalf = i <= n / 2;
      let dir;
      if (shape === 'up') dir = 1;
      else if (shape === 'down') dir = -1;
      else if (shape === 'arch') dir = firstHalf ? 1 : -1;
      else if (shape === 'valley') dir = firstHalf ? -1 : 1;
      else dir = i % 2 ? 1 : -1; // 이웃음
      let step = rng.weighted([1, 2, 3, 0], steps);
      if (shape === 'neighbor') step = 1;
      if (Math.abs(last) >= 3) { dir = -Math.sign(last); step = 1; }
      if (rng.chance(0.15)) dir = -dir;
      const mv = dir * step;
      cur += mv;
      last = mv;
      c.push(cur);
    }
    return c;
  }

  const noteCount = (rhythm) => rhythm.filter((d) => d > 0).length;

  function makeMotif(rng, ch, meter, cls, shape) {
    let r = pickRhythm(rng, ch, meter, cls);
    // 밝고 빠른 곡의 모티프는 음이 셋 이상이어야 모양이 생긴다
    for (let k = 0; k < 4 && !cls && ch.rhythm.sparse < 2 && noteCount(r.rhythm) < 3; k++) r = pickRhythm(rng, ch, meter, cls);
    const sh = shape || rng.pick(['up', 'down', 'arch', 'valley', 'neighbor']);
    return { cls: r.cls, rhythm: r.rhythm, shape: sh, contour: genContour(rng, noteCount(r.rhythm), sh, ch.steps) };
  }

  // 변형: 윤곽 뒤집기 / 끝 두 음 바꾸기 / 긴 음 쪼개기
  function vary(rng, m) {
    const v = { ...m, rhythm: [...m.rhythm], contour: [...m.contour] };
    const kind = rng.weighted(['invert', 'tail', 'split'], [1, 1.5, 1]);
    if (kind === 'invert') v.contour = v.contour.map((x) => -x);
    else if (kind === 'tail' && v.contour.length >= 3) {
      const n = v.contour.length;
      v.contour[n - 1] = v.contour[n - 2] + rng.pick([-2, -1, 1, 2]);
    } else {
      // 긴 음 하나를 둘로 쪼개고, 뒤쪽 반은 한 칸 위 음으로
      const i = v.rhythm.findIndex((d) => d >= 1);
      if (i >= 0) {
        const idx = noteCount(v.rhythm.slice(0, i));
        const d = v.rhythm[i];
        v.rhythm.splice(i, 1, d / 2, d / 2);
        v.contour.splice(idx + 1, 0, (v.contour[idx] || 0) + 1);
      }
    }
    return v;
  }

  function isStrong(pos, dur, meter) {
    return Math.abs(pos) < 1e-6 || (meter === 4 && Math.abs(pos - 2) < 1e-6) || dur >= 1.5;
  }

  // 모티프를 한 마디에 앉힌다. startTarget 근처 코드톤에서 시작해 윤곽대로 음계를 오르내린다.
  // 음역을 넘으면 음 하나를 옥타브 옮기지 않고(어색한 9도 도약이 생긴다) 마디 전체의 시작점을 옮겨 다시 앉힌다
  function realize(m, barStart, startTarget, ctx) {
    const attempt = (st) => {
      const notes = [];
      let t = barStart, k = 0, first = null, prevP = null;
      for (const d of m.rhythm) {
        const dur = Math.abs(d);
        if (d > 0) {
          const ch = ctx.chordAt(t);
          const set = ctx.scaleAt(t);
          let p;
          if (first === null) {
            p = nearestIn(Math.round(st), ctx.targets(ch));
            first = p;
          } else {
            const step = (m.contour[k] || 0) - (m.contour[k - 1] || 0);
            p = stepFrom(first, m.contour[k] || 0, set);
            // 센박은 코드톤으로, 윤곽이 움직이는 방향을 지키고 같은 음 반복은 피한다
            if (isStrong(t - barStart, dur, ctx.meter)) p = nearestIn(p, ctx.targets(ch), null, Math.sign(step), step ? prevP : null);
            else p = snapScale(p, set);
          }
          notes.push({ pitch: p, start: t, dur });
          prevP = p;
          k++;
        }
        t += dur;
      }
      const over = notes.reduce((a, n) => a + Math.max(0, n.pitch - ctx.hi - 1, ctx.lo - 1 - n.pitch), 0);
      return { notes, over };
    };
    let best = null;
    for (const shift of [0, -2, 2, -4, 4, -7, 7, -9, 9]) {
      const r = attempt(startTarget + shift);
      if (!best || r.over < best.over) best = r;
      if (r.over === 0) break;
    }
    return best.notes;
  }

  // 프레이즈를 맺는 마디. type: mid(중간 맺음, 3·5도), half(V에서 멈춤), auth(으뜸음), final(곡 끝, 온마디 으뜸음)
  function endBar(barStart, prev, ctx, type, rng) {
    const ch = ctx.chordAt(barStart);
    let rhythm = type === 'final' ? [ctx.meter] : [...rng.pick(ctx.meter === 3 ? END3 : END4)];
    let target;
    if (type === 'auth' || type === 'final') {
      target = tonicNear(prev, ctx);
    } else {
      // 근음보다 3·5도에 머무는 쪽이 덜 끝난 느낌을 준다
      target = nearestIn(prev, ctx.targets(ch), mod12(ch.root));
    }
    const notes = [];
    let t = barStart;
    const appog = type !== 'final' && type !== 'auth' && rng.chance(ctx.char.appog) && rhythm[0] >= 2;
    for (const d of rhythm) {
      const dur = Math.abs(d);
      if (d > 0) {
        if (notes.length === 0 && rhythm.filter((x) => x > 0).length > 1) {
          // 첫 음은 목표음으로 다가가는 이웃음
          notes.push({ pitch: stepFrom(target, prev > target ? 1 : -1, ctx.scaleAt(t)), start: t, dur });
        } else if (appog) {
          // 앞꾸밈음(아포자투라): 한 음 위에서 눌렀다가 목표음으로 내려앉는다
          notes.push({ pitch: stepFrom(target, 1, ctx.scaleAt(t)), start: t, dur: 1, appog: true });
          notes.push({ pitch: target, start: t + 1, dur: dur - 1 });
        } else notes.push({ pitch: target, start: t, dur });
      }
      t += dur;
    }
    return notes;
  }

  // 마지막 맺음 앞에서 음계로 미끄러져 들어가는 마디
  function climbBar(barStart, prev, ctx, cadTarget, rng) {
    const r = pickRhythm(rng, ctx.char, ctx.meter, rng.pick(['medium', 'busy', 'medium']));
    const n = noteCount(r.rhythm);
    const dir = cadTarget >= prev ? 1 : -1;
    const set0 = ctx.scaleAt(barStart);
    const start = stepFrom(cadTarget, -dir * (n + 1), set0);
    const m = { rhythm: r.rhythm, contour: Array.from({ length: n }, (_, i) => dir * i) };
    return realize(m, barStart, start, { ...ctx, lo: ctx.lo - 2, hi: ctx.hi + 2 });
  }

  // 8마디 한 섹션의 멜로디 (모티프 → 대답 → 반복 → 맺음 ×2)
  function sectionMelody(off, motif, ctx, rng, endType, base) {
    const M = ctx.meter;
    const notes = [];
    const last = () => (notes.length ? notes[notes.length - 1].pitch : base);
    const ans = makeMotif(rng, ctx.char, M, null, motif.shape === 'up' || motif.shape === 'arch' ? 'down' : 'up');
    const seqUp = rng.pick([2, 3, 4, -2]);
    const push = (ns) => { for (const n of ns) notes.push(n); };
    // 쉼 없이 이어지는 마디의 시작음은 앞 음에서 5도 넘게 떨어지지 않게 (옥타브를 옮겨 가까운 쪽으로)
    const near = (want) => {
      const prev = last();
      let w = want;
      while (w - prev > 7) w -= 12;
      while (prev - w > 7) w += 12;
      return w < ctx.lo - 2 || w > ctx.hi + 2 ? prev + Math.sign(want - prev) * 5 : w;
    };

    push(realize(motif, off, base, ctx));                                  // 1: 모티프
    push(realize(ans, off + M, last() + rng.pick([-1, 1, 2]), ctx));      // 2: 대답
    push(realize(motif, off + 2 * M, near(base + seqUp), ctx));            // 3: 모티프를 옮겨서 (반복 진행)
    push(endBar(off + 3 * M, last(), ctx, 'mid', rng));                    // 4: 중간 맺음
    push(realize(motif, off + 4 * M, base, ctx));                          // 5: 모티프 다시
    push(realize(vary(rng, ans), off + 5 * M, last() + rng.pick([-1, 1]), ctx)); // 6: 대답 변형
    push(cadenceBars(off + 6 * M, last(), ctx, endType, rng));          // 7·8: 맺음
    return notes;
  }

  function cadenceBars(at, prev, ctx, endType, rng) {
    const M = ctx.meter;
    let cadTarget;
    if (endType === 'auth' || endType === 'final') cadTarget = tonicNear(prev, ctx);
    else cadTarget = nearestIn(prev, ctx.targets(ctx.chordAt(at + M)), mod12(ctx.chordAt(at + M).root));
    const climb = climbBar(at, prev, ctx, cadTarget, rng);
    const lastP = climb.length ? climb[climb.length - 1].pitch : prev;
    return [...climb, ...endBar(at + M, lastP, ctx, endType === 'final' ? 'final' : endType === 'auth' ? 'auth' : 'half', rng)];
  }

  // 같은 마디 범위의 음표를 복사해 다른 위치로 옮긴다 (A 섹션 반복)
  function copyRange(notes, from, to, delta) {
    return notes.filter((n) => n.start >= from - 1e-6 && n.start < to - 1e-6).map((n) => ({ ...n, start: n.start + delta }));
  }

  // ---------- 작곡 ----------

  function compose(opts = {}) {
    const mood = MOODS[opts.mood] ? opts.mood : 'bright';
    const moodIdx = Object.keys(MOODS).indexOf(mood);
    const meter = opts.meter === 3 ? 3 : 4;
    const bars = Math.max(8, Math.min(32, Math.round((opts.bars || 16) / 8) * 8));
    const seed = Number.isFinite(opts.seed) ? opts.seed : 1;
    const rng = makeRng((seed * 9973 + moodIdx * 131 + meter * 17 + bars) >>> 0);
    const mode = opts.mode === 'major' || opts.mode === 'minor' ? opts.mode : MOODS[mood].mode;
    const tonic = Number.isInteger(opts.tonic) ? mod12(opts.tonic) : rng.pick(KEYS[mode]);
    const key = { tonic, mode };
    const [tlo, thi] = MOODS[mood].tempo;
    const bpm = Number.isFinite(opts.tempo) ? Math.round(opts.tempo) : Math.round(rng.int(tlo, thi) / 2) * 2;
    const ch = CHAR[mood];
    const minor = mode === 'minor';
    const prog = progressionFor(mood, mode);

    // 형식
    let form;
    if (bars === 8) form = ['A*'];
    else if (bars === 16) form = rng.chance(mood === 'calm' || mood === 'sad' || mood === 'dreamy' ? 0.55 : 0.3) ? ['A', 'A*'] : ['A', 'B*'];
    else if (bars === 24) form = ['A', 'A2', 'B*'];
    else form = ['A', 'A2', 'B', 'A*'];
    const formName = form.map((f) => f[0]).join('').replace(/AA$/, "AA'");

    // 섹션별 코드 (마디마다 코드 이름 목록)
    const aP1 = rng.pick(prog.A);
    let aP2 = rng.pick(prog.A);
    if (rng.chance(0.5)) aP2 = aP1; // 앞뒤 프레이즈가 같은 진행이면 더 귀에 붙는다
    const bP1 = rng.pick(prog.B);
    const bP2 = mood === 'jazzy' && bP1[0] === 'III7' ? ['II7', 'II7', 'V', 'V'] : rng.pick([...prog.B, ...prog.A]);
    const harmonyFor = (sec) => {
      const isB = sec[0] === 'B';
      const final = sec.endsWith('*') || sec === 'A2';
      const p1 = (isB ? bP1 : aP1).map((x) => [x]);
      const p2raw = (isB ? bP2 : aP2).map((x) => [x]);
      const endType = final ? 'auth' : 'half';
      return [...p1, ...cadence(p2raw, endType, minor, meter, rng)];
    };

    const barChords = [];
    const sections = [];
    form.forEach((sec, i) => {
      sections.push({ name: sec[0], start: i * 8 * meter, bars: 8 });
      barChords.push(...harmonyFor(sec));
    });
    // 같은 A 섹션은 화성도 똑같이 (끝 두 마디만 맺음에 따라 다름)
    const firstA = barChords.slice(0, 8);
    form.forEach((sec, i) => {
      if (i > 0 && sec[0] === 'A') for (let b = 0; b < 6; b++) barChords[i * 8 + b] = firstA[b];
    });
    if (form.length === 4) for (let b = 6; b < 8; b++) barChords[24 + b] = barChords[8 + b]; // AABA: 마지막 A = 두 번째 A

    // 코드 목록 (같은 코드가 이어지면 합친다)
    const chords = [];
    barChords.forEach((names, b) => {
      const len = meter / names.length;
      names.forEach((nm, k) => {
        const [iv, q] = RN[nm];
        const c = { root: mod12(tonic + iv), q, start: b * meter + k * len, dur: len };
        const prev = chords[chords.length - 1];
        if (prev && prev.root === c.root && prev.q === c.q) prev.dur += c.dur;
        else chords.push(c);
      });
    });
    const chordAt = (t) => {
      let c = chords[0];
      for (const x of chords) if (x.start <= t + 1e-6) c = x;
      return c;
    };

    // 음역: 으뜸음을 F4~E5 사이(G4 근처)에 두고 아래로 4도, 위로 7도 정도. 전체로 A3~F5 안
    const home = [65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76].find((p) => mod12(p) === tonic);
    const ctx = {
      key, meter, char: ch, chordAt,
      scaleAt: (t) => scaleSet(key, chordAt(t)),
      targets: (c) => targetSet(c, mood === 'jazzy'),
      lo: Math.max(57, home - 5), hi: Math.min(81, home + 10),
    };

    // 섹션 A·B 모티프
    const motifA = makeMotif(rng, ch, meter);
    const contrast = noteCount(motifA.rhythm) >= 4 ? rng.pick(['sparse', 'medium']) : rng.pick(['busy', 'sync', 'medium']);
    const motifB = makeMotif(rng, { ...ch, rhythm: { [contrast]: 1 } }, meter, contrast);
    let baseA = home + rng.pick([-1, 0, 2]);
    if (baseA < 67) baseA += 2; // 으뜸음이 낮은 조(F, F#)는 조금 올려 노래 음역 가운데로

    let melody = [];
    let aNotes = null; // 첫 A의 멜로디 (반복용)
    form.forEach((sec, i) => {
      const off = i * 8 * meter;
      const endType = sec.endsWith('*') ? 'final' : sec === 'A2' ? 'auth' : 'half';
      if (sec[0] === 'B') {
        // 브리지: 다른 리듬, 더 높은 음역에서 절정
        const bctx = { ...ctx, lo: ctx.lo + 2, hi: Math.min(83, ctx.hi + 3) };
        melody.push(...sectionMelody(off, motifB, bctx, rng, endType, baseA + rng.pick([3, 4])));
      } else if (!aNotes) {
        aNotes = sectionMelody(off, motifA, ctx, rng, endType, baseA);
        melody.push(...aNotes);
      } else {
        // 다시 오는 A: 앞 여섯 마디는 그대로, 끝 두 마디만 새로 맺는다
        const head = copyRange(aNotes, 0, 6 * meter, off);
        melody.push(...head);
        const prev = head.length ? head[head.length - 1].pitch : baseA;
        if (form.length === 4 && sec === 'A*') {
          // AABA의 마지막 A: 일곱째 마디는 두 번째 A와 같게, 끝 마디는 온마디 으뜸음으로
          const bar7 = copyRange(melody, 14 * meter, 15 * meter, 16 * meter);
          melody.push(...bar7);
          const p7 = bar7.length ? bar7[bar7.length - 1].pitch : prev;
          melody.push(...endBar(off + 7 * meter, p7, ctx, 'final', rng));
        } else melody.push(...cadenceBars(off + 6 * meter, prev, ctx, endType, rng));
      }
    });

    melody.sort((a, b) => a.start - b.start);
    melody = addPickups(melody, ctx, rng, bars);
    melody = addAnticipations(melody, ctx, rng, bars);
    melody = cleanup(melody, ctx, bars);
    shapeVelocity(melody, ctx, sections);

    const accomp = accompaniment(chords, meter);
    const name = makeTitle(rng, mood);

    return {
      name,
      bpm,
      meter,
      bars,
      key,
      melody: melody.map((n) => ({ pitch: n.pitch, start: n.start, dur: n.dur, vel: n.vel, track: 0 })),
      accomp,
      original: [...melody.map((n) => ({ pitch: n.pitch, start: n.start, dur: n.dur, vel: n.vel, track: 0 })), ...accomp],
      chords,
      melodyTracks: [0],
      trackRanking: [],
      composed: { mood, seed, form: formName, sections, title: name },
    };
  }

  // 프레이즈 끝의 쉼 일부를 다음 프레이즈로 들어가는 못갖춘마디 음으로
  function addPickups(notes, ctx, rng, bars) {
    const out = [...notes];
    for (let i = 0; i < out.length - 1; i++) {
      const n = out[i], next = out[i + 1];
      const gap = next.start - (n.start + n.dur);
      if (gap < 1 || !rng.chance(ctx.char.pickup)) continue;
      const pu = gap >= 1.5 && rng.chance(0.5) ? [0.5, 0.5] : [rng.pick([0.5, 1])];
      const total = pu.reduce((a, b) => a + b, 0);
      let t = next.start - total;
      const set = ctx.scaleAt(next.start);
      let p = stepFrom(next.pitch, -pu.length * (rng.chance(0.7) ? 1 : -1), set);
      const dir = Math.sign(next.pitch - p) || 1;
      const add = [];
      for (const d of pu) {
        add.push({ pitch: p, start: t, dur: d });
        t += d;
        p = stepFrom(p, dir, set);
      }
      out.splice(i + 1, 0, ...add);
      i += add.length;
    }
    return out;
  }

  // 재즈풍·신나는 곡: 마디 첫 음을 8분음표 당겨 친다
  function addAnticipations(notes, ctx, rng, bars) {
    const M = ctx.meter, end = bars * M;
    for (let i = 1; i < notes.length; i++) {
      const n = notes[i], prev = notes[i - 1];
      if (n.start >= end - M - 1e-6) continue; // 마지막 으뜸음은 정박에
      if (Math.abs(n.start / M - Math.round(n.start / M)) > 1e-6 || n.dur < 1) continue;
      const room = n.start - (prev.start + prev.dur);
      if ((room >= 0.5 || prev.dur >= 1.5) && rng.chance(ctx.char.antic)) {
        if (prev.start + prev.dur > n.start - 0.5) prev.dur = n.start - 0.5 - prev.start;
        n.start -= 0.5;
        n.dur += 0.5;
      }
    }
    return notes;
  }

  function cleanup(notes, ctx, bars) {
    const end = bars * ctx.meter;
    const s = notes.filter((n) => n.dur > 0.05 && n.start < end - 1e-6).sort((a, b) => a.start - b.start);
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i].start + s[i].dur > s[i + 1].start) s[i].dur = Math.max(0.25, s[i + 1].start - s[i].start);
    }
    // 큰 도약(6도 넘게)은 옥타브를 옮겨 줄인다. 단, 다음 음과의 도약이 더 커지면 그대로 둔다
    for (let i = 1; i < s.length; i++) {
      const d = s[i].pitch - s[i - 1].pitch;
      if (Math.abs(d) <= 9) continue;
      const cand = s[i].pitch - 12 * Math.sign(d);
      const next = s[i + 1];
      const worse = next && Math.abs(next.pitch - cand) > Math.max(9, Math.abs(next.pitch - s[i].pitch));
      if (!worse && cand >= ctx.lo - 2 && cand <= ctx.hi + 4) s[i].pitch = cand;
    }
    // 음역 밖으로 튄 음은 옥타브를 옮겨 들인다
    for (const n of s) {
      while (n.pitch > ctx.hi + 5) n.pitch -= 12;
      while (n.pitch < ctx.lo - 3) n.pitch += 12;
    }
    const last = s[s.length - 1];
    if (last) last.dur = Math.max(last.dur, end - last.start);
    return s;
  }

  // 프레이즈 안에서 셋째 마디로 갈수록 세게, 맺음은 부드럽게. 브리지는 조금 더 세게
  function shapeVelocity(notes, ctx, sections) {
    const M = ctx.meter;
    for (const n of notes) {
      const bar = Math.floor(n.start / M + 1e-6);
      const inPhrase = bar % 4;
      const sec = sections.find((s) => n.start >= s.start - 1e-6 && n.start < s.start + s.bars * M);
      let v = 0.66 + [0, 0.04, 0.08, 0.02][inPhrase];
      if (sec && sec.name === 'B') v += 0.05;
      if (Math.abs(n.start - Math.round(n.start)) < 1e-6 && Math.round(n.start) % M === 0) v += 0.03;
      if (n.appog) v += 0.04;
      n.vel = Math.max(0.6, Math.min(0.85, v));
    }
    const last = notes[notes.length - 1];
    if (last) last.vel = 0.75;
  }

  // '원곡 듣기'용 반주: 베이스 근음 + 멜로디보다 낮은 3화음
  function accompaniment(chords, meter) {
    const out = [];
    for (const c of chords) {
      const bass = 36 + c.root - (c.root > 7 ? 12 : 0);
      let r = 48 + c.root;
      if (r > 55) r -= 12;
      const triad = BASE[c.q].slice(0, 3).map((i) => r + i);
      for (let t = c.start; t < c.start + c.dur - 1e-6; t += meter) {
        const len = Math.min(meter, c.start + c.dur - t);
        out.push({ pitch: bass, start: t, dur: len, vel: 0.5, track: 1 });
        if (meter === 3) {
          // 왈츠: 쿵-짝-짝
          for (const x of [1, 2]) if (x < len) for (const p of triad) out.push({ pitch: p, start: t + x, dur: 0.9, vel: 0.42, track: 1 });
        } else {
          for (const x of [0, 2]) if (x < len) for (const p of triad) out.push({ pitch: p, start: t + x, dur: Math.min(2, len - x), vel: 0.42, track: 1 });
        }
      }
    }
    return out;
  }

  function makeTitle(rng, mood) {
    const [adjs, nouns] = TITLE[mood];
    if (rng.chance(0.3)) {
      const a = rng.pick(nouns);
      let b = rng.pick(nouns);
      if (b === a) b = nouns[(nouns.indexOf(a) + 1) % nouns.length];
      return `${a}의 ${b}`;
    }
    return `${rng.pick(adjs)} ${rng.pick(nouns)}`;
  }

  // 기존 코드 진행과 직전 음을 바탕으로 선택한 원곡 구간의 선율만 다시 생성한다.
  function writePhrase(song, first, last, mood, seed) {
    const { meter, key } = song;
    const rng = makeRng(seed), char = CHAR[mood];
    const chords = JZ.applyOverrides(song, song.chords).map(c => c.locked
      ? { ...c, q: JZ.TYPES[c.type].family } : c);
    const chordAt = JZ.ARR.makeChordAt(chords);
    const ctx = {
      key, meter, char, chordAt, lo: 59, hi: 83,
      scaleAt: t => scaleSet(key, chordAt(t)),
      targets: c => targetSet(c, mood === 'jazzy'),
    };
    const motif = makeMotif(rng, char, meter);
    let prev = song.melody.filter(n => n.start < first * meter).at(-1)?.pitch ?? 72;
    const notes = [];
    for (let b = first; b < last; b++) {
      const m = (b - first) % 2 === 0 ? vary(rng, motif) : makeMotif(rng, char, meter);
      const ns = realize(m, b * meter, Math.min(79, Math.max(64, prev + rng.pick([-2, 0, 2]))), ctx);
      if (b === song.bars - 1) {
        const end = ns.at(-1);
        end.pitch = nearestIn(end.pitch, ctx.targets(chordAt(end.start)));
        end.dur = last * meter - end.start;
      }
      prev = ns.at(-1).pitch;
      notes.push(...ns);
    }
    shapeVelocity(notes, ctx, []);
    return notes.map(n => ({ ...n, track: 0 }));
  }

  JZ.writePhrase = writePhrase;
  JZ.COMPOSE_MOODS = MOODS;
  JZ.compose = compose;
})(typeof window !== 'undefined' ? window : globalThis);
