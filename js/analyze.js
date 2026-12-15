// MIDI → 곡 모델: 박자·템포, 멜로디 추출, 조성, 마디별 화성 분석.
// 시간 단위는 모두 '박'(4분음표 = 1).
(function (root) {
  const JZ = (root.JZ = root.JZ || {});
  const { mod12, BASE, detectKey } = JZ;

  const GM_NAMES = [
    'Piano', 'Bright Piano', 'Electric Grand', 'Honky-tonk', 'Electric Piano', 'Electric Piano 2', 'Harpsichord', 'Clavinet',
    'Celesta', 'Glockenspiel', 'Music Box', 'Vibraphone', 'Marimba', 'Xylophone', 'Tubular Bells', 'Dulcimer',
    'Organ', 'Percussive Organ', 'Rock Organ', 'Church Organ', 'Reed Organ', 'Accordion', 'Harmonica', 'Bandoneon',
    'Nylon Guitar', 'Steel Guitar', 'Jazz Guitar', 'Clean Guitar', 'Muted Guitar', 'Overdrive Guitar', 'Distortion Guitar', 'Guitar Harmonics',
    'Acoustic Bass', 'Finger Bass', 'Pick Bass', 'Fretless Bass', 'Slap Bass', 'Slap Bass 2', 'Synth Bass', 'Synth Bass 2',
    'Violin', 'Viola', 'Cello', 'Contrabass', 'Tremolo Strings', 'Pizzicato', 'Harp', 'Timpani',
    'Strings', 'Slow Strings', 'Synth Strings', 'Synth Strings 2', 'Choir', 'Voice', 'Synth Voice', 'Orchestra Hit',
    'Trumpet', 'Trombone', 'Tuba', 'Muted Trumpet', 'French Horn', 'Brass', 'Synth Brass', 'Synth Brass 2',
    'Soprano Sax', 'Alto Sax', 'Tenor Sax', 'Baritone Sax', 'Oboe', 'English Horn', 'Bassoon', 'Clarinet',
    'Piccolo', 'Flute', 'Recorder', 'Pan Flute', 'Bottle', 'Shakuhachi', 'Whistle', 'Ocarina',
    'Square Lead', 'Saw Lead', 'Calliope Lead', 'Chiff Lead', 'Charang Lead', 'Voice Lead', 'Fifths Lead', 'Bass Lead',
    'New Age Pad', 'Warm Pad', 'Polysynth Pad', 'Choir Pad', 'Bowed Pad', 'Metallic Pad', 'Halo Pad', 'Sweep Pad',
    'Rain', 'Soundtrack', 'Crystal', 'Atmosphere', 'Brightness', 'Goblins', 'Echoes', 'Sci-fi',
    'Sitar', 'Banjo', 'Shamisen', 'Koto', 'Kalimba', 'Bagpipe', 'Fiddle', 'Shanai',
    'Tinkle Bell', 'Agogo', 'Steel Drums', 'Woodblock', 'Taiko', 'Melodic Tom', 'Synth Drum', 'Reverse Cymbal',
    'Fret Noise', 'Breath', 'Seashore', 'Bird', 'Telephone', 'Helicopter', 'Applause', 'Gunshot',
  ];

  // 템포가 여러 번 바뀌면 가장 오래 유지된 템포를 쓴다
  function mainTempo(midi) {
    const ts = midi.header.tempos;
    if (!ts.length) return 120;
    let end = 1;
    for (const tr of midi.tracks) {
      for (const n of tr.notes) end = Math.max(end, n.ticks + n.durationTicks);
    }
    const total = new Map();
    const events = ts[0].ticks > 0 ? [{ ticks: 0, bpm: 120 }, ...ts] : ts;
    events.forEach((t, i) => {
      const len = Math.min(end, events[i + 1]?.ticks ?? end) - t.ticks;
      const key = Math.round(t.bpm);
      const seconds = Math.max(0, len) * 60 / (midi.header.ppq * t.bpm);
      total.set(key, (total.get(key) || 0) + seconds);
    });
    return [...total.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }

  // @tonejs/midi 객체를 내부 입력 형식으로
  function fromMidi(midi, name) {
    const ppq = midi.header.ppq || 480;
    const timeSigs = midi.header.timeSignatures.map((t) => ({ beat: t.ticks / ppq, num: t.timeSignature[0], den: t.timeSignature[1] }));
    const notes = [];
    const tracks = [];
    midi.tracks.forEach((tr, ti) => {
      const isDrum = tr.channel === 9 || !!tr.instrument?.percussion;
      const program = tr.instrument ? tr.instrument.number : 0;
      const channel = isDrum ? 9 : tr.channel ?? 0;
      tracks.push({ name: (tr.name || '').trim(), count: tr.notes.length, channel, isDrum, program,
        instrument: isDrum ? 'Drums' : GM_NAMES[program] || '' });
      for (const n of tr.notes) {
        notes.push({ pitch: n.midi, start: n.ticks / ppq, dur: Math.max(1, n.durationTicks) / ppq,
          vel: n.velocity, track: ti, program: n.program ?? program });
      }
    });
    const tempos = midi.header.tempos.map(t => ({ beat: t.ticks / ppq, bpm: t.bpm }));
    return { name, bpm: mainTempo(midi), timeSigs, tempos, notes, tracks };
  }

  // 박자표가 중간에 바뀌는 곡(2/4 한 마디, 6/4 구간 등)은 그 마디 뒤에 쉼을 넣어
  // 기본 박자의 마디 길이에 맞춘다. 그래야 그 뒤의 강박이 어긋나지 않는다.
  function normalizeBars(notes, sigs, meter) {
    if (!sigs || sigs.length < 2) return notes;
    const segs = sigs
      .map((s, i) => ({ start: s.beat, bpb: (s.num * 4) / s.den, end: i + 1 < sigs.length ? sigs[i + 1].beat : Infinity }))
      .filter((s) => s.end > s.start);
    if (segs.every((s) => Math.abs(s.bpb - meter) < 0.01)) return notes;
    const map = (t) => {
      let out = 0;
      for (const sg of segs) {
        if (t <= sg.start) break;
        const len = Math.min(t, sg.end) - sg.start;
        if (Math.abs(sg.bpb - meter) < 0.01) {
          out += len;
          continue;
        }
        const padded = Math.ceil(sg.bpb / meter - 1e-6) * meter;
        const full = Math.floor(len / sg.bpb + 1e-9);
        out += full * padded + (len - full * sg.bpb);
      }
      return out;
    };
    return notes.map((n) => {
      const st = map(n.start);
      return { ...n, start: st, dur: Math.max(0.05, map(n.start + n.dur) - st) };
    });
  }

  // 가장 오래 쓰인 박자 → 3 또는 4
  function mainMeter(input) {
    const sigs = input.timeSigs && input.timeSigs.length ? input.timeSigs : [{ beat: 0, num: (input.timeSig || [4, 4])[0], den: (input.timeSig || [4, 4])[1] }];
    const end = Math.max(JZ.endOf(input.notes), 1);
    let three = 0, other = 0;
    sigs.forEach((s, i) => {
      const len = Math.max(0, (i + 1 < sigs.length ? sigs[i + 1].beat : end) - s.beat);
      const bpb = (s.num * 4) / s.den;
      if (Math.abs(bpb - 3) < 0.01 || (s.num === 6 && s.den === 8)) three += len;
      else other += len;
    });
    return three > other ? 3 : 4;
  }

  // 16분음표 격자와 셋잇단 격자 중 가까운 쪽으로 정렬
  function snap(t) {
    const a = Math.round(t * 4) / 4;
    const b = Math.round(t * 3) / 3;
    return Math.abs(a - t) <= Math.abs(b - t) + 0.01 ? a : b;
  }

  function quantize(notes) {
    return notes.map((n) => {
      const start = snap(n.start);
      const end = Math.max(snap(n.start + n.dur), start + 0.25);
      return { ...n, start, dur: end - start, timingOffset: n.start - start };
    });
  }

  // 같은 시점에 울리는 음 중 가장 높은 음을 멜로디로 (skyline)
  function skyline(notes) {
    const s = [...notes].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
    // 한 성부뿐인 트랙의 음역 이동은 그대로 보존한다. 짧은 레가토 겹침은 허용한다.
    const mono = s.every((n, i) => !i || (n.start - s[i - 1].start > 0.06
      && s[i - 1].start + s[i - 1].dur <= n.start + 0.1));
    const mel = [];
    const recent = [];
    let i = 0;
    while (i < s.length) {
      const t = s[i].start;
      let top = s[i];
      let j = i;
      while (j < s.length && s[j].start - t < 0.06) {
        if (s[j].pitch > top.pitch) top = s[j];
        j++;
      }
      i = j;
      const prev = mel[mel.length - 1];
      if (prev && t - (prev.start + prev.dur) >= 2) recent.length = 0;
      const avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : top.pitch;
      if (prev && prev.start + prev.dur > t + 0.1 && prev.pitch > top.pitch) continue; // 지속음 아래의 내성
      if (!mono && recent.length >= 4 && top.pitch < avg - 12) continue;
      if (prev && prev.start + prev.dur > t) prev.dur = Math.max(0.125, t - prev.start);
      mel.push({ ...top, src: top });
      recent.push(top.pitch);
      if (recent.length > 8) recent.shift();
    }
    return mel;
  }

  // ---- 멜로디 트랙 고르기 ----
  // 실제 MIDI는 트랙이 10개 안팎이고, 가장 높은 트랙이 멜로디가 아닌 경우가 많다 (피콜로 필인, 현악 패드 등).
  // 곡 전체에서 얼마나 오래, 단선율로, 노래 음역에서, 적당한 밀도로 연주하는지와 악기·트랙 이름을 함께 본다.

  const NAME_STRONG = /lead\s*vo|\bmain\b|vocal\s*lead|mel+od|멜로디|주선율|가이드/i;
  const NAME_GOOD = /vocal|voice|vox|sing|보컬|노래/i;
  const NAME_LEAD = /lead|solo|theme|리드|솔로/i;
  const NAME_BAD = /back|bkg|bgv|harm|chorus|pad|bass|\bbase\b|drum|perc|rhythm|rhy\b|keys|strings|\bstr\b|comp|arp|베이스|드럼|반주|코러스/i;

  function programBonus(p) {
    if (p === 58) return -0.5; // 튜바
    if (p >= 32 && p <= 39) return -2; // 베이스
    if (p === 87) return -1; // 베이스 리드
    if ((p >= 52 && p <= 54) || p === 85) return 1; // 합창·목소리
    if (p >= 64 && p <= 79) return 1; // 색소폰·목관·플루트
    if (p >= 80 && p <= 84) return 0.8; // 신스 리드
    if (p >= 56 && p <= 61) return 0.6; // 트럼펫·호른
    if (p === 22 || p === 40 || p === 41 || p === 110) return 0.6; // 하모니카·바이올린·피들
    if (p >= 88 && p <= 95) return -0.8; // 패드
    if (p >= 48 && p <= 51) return -0.6; // 현악 합주
    if (p >= 24 && p <= 31) return -0.3; // 기타
    if (p >= 112) return -1.5; // 효과음
    return 0;
  }

  function nameBonus(name) {
    if (!name) return 0;
    if (NAME_STRONG.test(name)) return 2;
    let b = 0;
    if (NAME_GOOD.test(name)) b += 1.2;
    else if (NAME_LEAD.test(name)) b += 0.8;
    if (NAME_BAD.test(name)) b -= 1.5;
    return b;
  }

  function trackScore(ns, info, bars, meter) {
    const activeBars = new Set(ns.map((n) => Math.floor(n.start / meter))).size;
    const coverage = Math.min(1, activeBars / bars);
    const onsets = new Map();
    for (const n of ns) {
      const k = Math.round(n.start * 8);
      onsets.set(k, (onsets.get(k) || 0) + 1);
    }
    const mono = [...onsets.values()].filter((c) => c === 1).length / onsets.size;
    const mean = ns.reduce((a, n) => a + n.pitch, 0) / ns.length;
    const pitchFit = mean < 62 ? Math.max(0, 1 - (62 - mean) / 12) : mean > 80 ? Math.max(0, 1 - (mean - 80) / 12) : 1;
    const d = onsets.size / Math.max(1, activeBars);
    const densFit = d < 1.5 ? d / 1.5 : d <= 10 ? 1 : Math.max(0, 1 - (d - 10) / 14);
    const prog = info && !info.isDrum ? programBonus(info.program) : 0;
    const name = nameBonus(info && info.name);
    // 노래 선율은 거의 항상 한 음씩이라 단선율 비중을 크게 둔다
    return { score: 3 * coverage + 2.5 * mono + pitchFit + densFit + prog + name, coverage, mono, mean };
  }

  // 멜로디 줄의 빈 곳(2마디 이상) 목록
  function gapsOf(mel, endBeat, minGap) {
    const gaps = [];
    let cur = 0;
    for (const n of [...mel].sort((a, b) => a.start - b.start)) {
      if (n.start - cur >= minGap) gaps.push([cur, n.start]);
      cur = Math.max(cur, n.start + n.dur);
    }
    if (endBeat - cur >= minGap) gaps.push([cur, endBeat]);
    return gaps;
  }

  // forced: 사용자가 고른 트랙 번호 (없으면 자동)
  function splitMelody(notes, trackInfo, meter, bars, forced) {
    const byTrack = new Map();
    for (const n of notes) {
      if (!byTrack.has(n.track)) byTrack.set(n.track, []);
      byTrack.get(n.track).push(n);
    }
    const ranking = [...byTrack.entries()]
      .filter(([, ns]) => ns.length >= 4)
      .map(([id, ns]) => ({ id, count: ns.length, ...trackScore(ns, trackInfo[id], bars, meter) }))
      .sort((a, b) => b.score - a.score);

    let used = [];
    let melody;
    if (forced != null && byTrack.has(forced)) {
      melody = skyline(byTrack.get(forced));
      used = [forced];
    } else if (ranking.length <= 1) {
      melody = skyline(notes);
      used = ranking.map((r) => r.id);
    } else {
      const best = ranking[0];
      melody = skyline(byTrack.get(best.id));
      used = [best.id];
      // 주 멜로디가 2마디 이상 쉬면 다음 후보 트랙으로 메운다 (간주의 리드 기타, 인트로 리프 등)
      const end = JZ.endOf(notes);
      for (const cand of ranking.slice(1, 4)) {
        if (cand.score < best.score - 3 || cand.mono < 0.6 || cand.mean < 52) continue;
        const gaps = gapsOf(melody, end, 2 * meter);
        if (!gaps.length) break;
        let added = 0;
        for (const [g0, g1] of gaps) {
          const inGap = byTrack.get(cand.id).filter((n) => n.start >= g0 + 0.25 && n.start < g1 - 0.25);
          const part = skyline(inGap);
          for (const m of part) m.dur = Math.min(m.dur, g1 - m.start);
          for (const n of part) melody.push(n);
          added += part.length;
        }
        if (added) used.push(cand.id);
      }
      melody.sort((a, b) => a.start - b.start);
    }
    const picked = new Set(melody.map((m) => m.src));
    const accomp = notes.filter((n) => !picked.has(n));
    for (const m of melody) delete m.src;
    return { melody, accomp, used, ranking };
  }

  // ---- 화성 분석 ----

  // 조성 안에서 흔히 쓰이는 코드에 가산점
  function priorFor(root, q, key) {
    const deg = mod12(root - key.tonic);
    const table = key.mode === 'major'
      ? { 0: { maj: 0.22 }, 2: { min: 0.12, dom: -0.02 }, 4: { min: 0.05, dom: -0.04 }, 5: { maj: 0.16 }, 7: { maj: 0.12, dom: 0.18 }, 9: { min: 0.12, dom: -0.04 }, 11: { dim: 0.0, hdim: 0.02 }, 10: { maj: -0.08 }, 8: { maj: -0.1 } }
      : { 0: { min: 0.22 }, 5: { min: 0.12 }, 7: { dom: 0.18, maj: 0.06, min: -0.02 }, 8: { maj: 0.1 }, 3: { maj: 0.08 }, 10: { maj: 0.06, dom: 0.06 }, 2: { hdim: 0.06, dim: 0.02 }, 11: { dim: 0.02 } };
    const row = table[deg];
    if (row && row[q] !== undefined) return row[q];
    if (q === 'dom') return -0.12; // 부속 도미넌트 정도는 허용
    return -0.25;
  }

  function emission(seg, root, q, key, hasAccomp) {
    const tones = BASE[q];
    const roleW = [1, 1, 0.65, 0.8];
    let fit = 0, out = 0;
    for (let pc = 0; pc < 12; pc++) {
      const iv = mod12(pc - root);
      const idx = tones.indexOf(iv);
      if (idx >= 0) fit += seg.hist[pc] * roleW[idx];
      else out += seg.hist[pc];
    }
    const total = seg.total || 1;
    let score = (fit - (hasAccomp ? 0.7 : 0.4) * out) / total;
    if (tones.length === 4) score -= 0.06;
    if (hasAccomp && seg.bass !== null && seg.bass === root) score += 0.22;
    if (!seg.total) score = 0;
    return score + priorFor(root, q, key);
  }

  function transition(a, b, midBar) {
    if (a.root === b.root && a.q === b.q) return midBar ? 0.22 : 0.08;
    let s = midBar ? -0.18 : 0;
    const motion = mod12(b.root - a.root);
    if (motion === 5) s += a.q === 'dom' ? 0.16 : 0.08; // 5도 하행 진행
    if (a.q === 'dom' && motion !== 5 && motion !== 0) s -= 0.06;
    return s;
  }

  function segmentHist(notes, t0, t1, melodySet, hasAccomp) {
    const hist = new Array(12).fill(0);
    let total = 0, bass = null, bassPitch = Infinity;
    for (const n of notes) {
      const ov = Math.min(n.start + n.dur, t1) - Math.max(n.start, t0);
      if (ov <= 0) continue;
      let w = ov;
      const isMel = melodySet.has(n);
      if (isMel) {
        w *= hasAccomp ? 0.6 : 1;
        if (Math.abs(n.start - t0) < 0.01) w *= 1.6; // 마디 첫 박 멜로디는 화성음일 가능성이 큼
        if (n.dur < 0.5) w *= 0.5;
      } else if (n.pitch < bassPitch && n.start < t0 + (t1 - t0) / 2) {
        bassPitch = n.pitch;
        bass = mod12(n.pitch);
      }
      hist[mod12(n.pitch)] += w;
      total += w;
    }
    return { hist, total, bass };
  }

  function analyzeChords(all, melody, accomp, key, meter, bars) {
    const hasAccomp = accomp.length >= melody.length * 0.3;
    const melodySet = new Set(melody);
    // 겹치는 음만 해당 구간의 히스토그램에 전달한다.
    const sorted = [...all].sort((a, b) => a.start - b.start);
    let active = [], next = 0;
    const units = []; // 4/4는 반 마디, 3/4는 한 마디 단위
    const unitLen = meter === 4 ? 2 : 3;
    const perBar = meter / unitLen;
    for (let b = 0; b < bars; b++) {
      for (let u = 0; u < perBar; u++) {
        const t0 = b * meter + u * unitLen;
        active = active.filter(n => n.start + n.dur > t0);
        while (next < sorted.length && sorted[next].start < t0 + unitLen) active.push(sorted[next++]);
        units.push({ t0, t1: t0 + unitLen, midBar: u > 0, ...segmentHist(active, t0, t0 + unitLen, melodySet, hasAccomp) });
      }
    }
    const cands = [];
    for (let r = 0; r < 12; r++) for (const q of Object.keys(BASE)) cands.push({ root: r, q });

    // 비터비: 각 단위마다 가장 그럴듯한 코드 경로
    const N = units.length, C = cands.length;
    const score = Array.from({ length: N }, () => new Float64Array(C));
    const back = Array.from({ length: N }, () => new Int32Array(C));
    for (let c = 0; c < C; c++) {
      score[0][c] = emission(units[0], cands[c].root, cands[c].q, key, hasAccomp);
      if (cands[c].root === key.tonic) score[0][c] += 0.08;
    }
    for (let i = 1; i < N; i++) {
      for (let c = 0; c < C; c++) {
        let best = -Infinity, arg = 0;
        for (let p = 0; p < C; p++) {
          const v = score[i - 1][p] + transition(cands[p], cands[c], units[i].midBar);
          if (v > best) { best = v; arg = p; }
        }
        score[i][c] = best + emission(units[i], cands[c].root, cands[c].q, key, hasAccomp);
        back[i][c] = arg;
      }
    }
    // 마지막은 으뜸화음으로 끝나는 쪽을 선호
    let end = 0, endBest = -Infinity;
    const tonicQ = key.mode === 'major' ? 'maj' : 'min';
    for (let c = 0; c < C; c++) {
      const v = score[N - 1][c] + (cands[c].root === key.tonic && cands[c].q === tonicQ ? 0.3 : 0);
      if (v > endBest) { endBest = v; end = c; }
    }
    const path = new Array(N);
    path[N - 1] = end;
    for (let i = N - 1; i > 0; i--) path[i - 1] = back[i][path[i]];

    const chords = [];
    for (let i = 0; i < N; i++) {
      const c = cands[path[i]];
      const last = chords[chords.length - 1];
      if (last && last.root === c.root && last.q === c.q) last.dur += unitLen;
      else chords.push({ root: c.root, q: c.q, start: units[i].t0, dur: unitLen });
    }
    return chords;
  }

  // 입력(파싱된 MIDI 또는 데모) → 곡 모델
  // opts.melodyTrack: 멜로디로 쓸 트랙 번호 (없으면 자동)
  function analyze(input, opts = {}) {
    const meter = mainMeter(input);
    // 타악기를 원본 연주에는 남기되 조성과 화음, 멜로디 추정에는 넣지 않는다.
    let notes = input.notes.filter(n => !input.tracks?.[n.track]?.isDrum && n.pitch >= 21 && n.pitch <= 108);
    if (!notes.length) throw new Error('이 MIDI 파일에는 연주할 음표가 없습니다. 드럼만 있는 파일인지 확인해 보세요.');
    notes = quantize(normalizeBars(notes, input.timeSigs, meter));

    // 앞쪽의 빈 마디는 잘라낸다
    const first = notes.reduce((t, n) => Math.min(t, n.start), Infinity);
    const shift = Math.floor(first / meter) * meter;
    if (shift > 0) notes = notes.map((n) => ({ ...n, start: n.start - shift }));

    const end = JZ.endOf(notes);
    const bars = Math.max(1, Math.ceil((end - 0.05) / meter));
    if (!Number.isFinite(bars) || bars > 4096) throw new Error('곡이 너무 깁니다. 4,096마디 이하로 나눠 주세요.');
    const { melody, accomp, used, ranking } = splitMelody(notes, input.tracks || [], meter, bars, opts.melodyTrack);
    const chart = input.demoId && JZ.demoChart?.(input.demoId, bars, meter);
    const key = chart?.key || detectKey(notes);
    const chords = chart?.chords || analyzeChords([...melody, ...accomp], melody, accomp, key, meter, bars);

    return {
      name: input.name,
      bpm: Math.round(input.bpm),
      meter,
      bars,
      key,
      melody: melody.sort((a, b) => a.start - b.start),
      accomp,
      original: notes,
      chords,
      melodyTracks: used,
      trackRanking: ranking.map((r) => ({ ...input.tracks?.[r.id], id: r.id, score: r.score, count: r.count })),
    };
  }

  // 박 단위를 factor배로 늘이거나 줄인다. 템포 숫자도 같이 바꾸므로 실제 빠르기는 그대로다.
  // (62 BPM 발라드를 스윙으로: 박을 두 배로 쪼개 124 BPM 스윙 위에 원래 속도로 노래한다)
  function rescale(song, factor) {
    if (!factor || factor === 1) return song;
    const sc = (n) => ({ ...n, start: n.start * factor, dur: n.dur * factor,
      ...(n.timingOffset ? { timingOffset: n.timingOffset * factor } : {}) });
    const bars = Math.max(1, Math.ceil(song.bars * factor - 1e-6));
    const chords = song.chords.map(sc);
    // 홀수 마디를 절반으로 줄일 때 남은 반 마디는 직전 화음을 유지한다.
    const last = chords[chords.length - 1];
    if (last) last.dur = bars * song.meter - last.start;
    return {
      ...song,
      bpm: Math.round(song.bpm * factor),
      bars,
      melody: song.melody.map(sc),
      accomp: song.accomp.map(sc),
      original: song.original.map(sc),
      chords,
      timeScale: factor,
    };
  }

  // 원곡 템포를 스타일 템포 범위에 맞춘다: 그대로, 두 배 단위, (그루브 스타일은) 절반 단위 중 범위에 가장 가까운 것
  function fitTempo(bpm, style) {
    const [lo, hi] = style.tempo;
    let best = null;
    for (const f of style.halfTime ? [1, 2, 0.5] : [1, 2]) {
      const t = bpm * f;
      const cost = (t < lo ? Math.log(lo / t) : t > hi ? Math.log(t / hi) : 0) + (f === 1 ? 0 : 0.05);
      if (!best || cost < best.cost) best = { factor: f, tempo: Math.round(Math.max(lo, Math.min(hi, t))), cost };
    }
    return best;
  }

  Object.assign(JZ, { GM_NAMES, fromMidi, analyze, rescale, fitTempo });
})(typeof window !== 'undefined' ? window : globalThis);
