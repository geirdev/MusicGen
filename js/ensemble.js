// 트랙은 편곡의 연주자다. 같은 역할을 맡거나 같은 악기를 써도 서로 합치지 않는다.
(function (root) {
  const JZ = root.JZ;
  const { makeChordAt, nearestChordTone } = JZ.ARR;
  const { mod12 } = JZ;
  const bassTrack = t => (t.program >= 32 && t.program <= 39) || t.program === 43 || /\bbass\b|베이스/i.test(t.name);
  const leadOf = song => song.melodyTracks[0] ?? song.melody[0].track;
  const chordPlayer = p => p < 8 || (p >= 16 && p < 21) || (p >= 24 && p < 32);
  const chordLayer = p => p === 46 || (p >= 48 && p <= 54) || (p >= 88 && p <= 95);

  // 한 채널에 킥·스네어·심벌을 트랙별로 나눈 MIDI도 각 트랙에 새 패턴을 배분한다.
  const drumFamily = { 35: 36, 37: 38, 40: 38, 44: 42, 46: 42, 57: 49, 59: 51 };
  function splitKit(lines) {
    const players = new Map(), counts = new Map();
    for (const [track, notes] of lines) {
      if (notes[0].part !== 'drums') continue;
      const hits = new Map();
      for (const { pitch } of notes) {
        const key = drumFamily[pitch] ?? pitch;
        hits.set(key, (hits.get(key) || 0) + 1);
      }
      for (const [key, count] of hits) {
        if (count <= (counts.get(key) || 0)) continue;
        counts.set(key, count);
        players.set(key, track);
      }
    }
    return pitch => players.get(drumFamily[pitch] ?? pitch);
  }

  function sourceTracks(song, mode) {
    if (song.midiTracks) return song.midiTracks.map((t, i) => ({
      ...t, id: 'track' + i, source: i, channel: t.isDrum ? 9 : t.channel ?? i % 9,
      part: t.isDrum ? 'drums' : i === leadOf(song) ? 'melody' : bassTrack(t) ? 'bass' : 'comp',
    }));
    if (mode !== 'original') return [];
    return ['멜로디', '반주'].map((name, i) => ({
      id: 'line' + i, name, channel: i, program: 0, part: i ? 'comp' : 'melody',
    }));
  }

  // 코드가 달라진 곳에서만 반주를 가까운 화음으로 옮긴다. 드럼 음높이는 악기 번호다.
  function harmonize(n, part, before, after) {
    if (part === 'drums' || n.pitch < 21 || n.pitch > 108) return n.pitch;
    const same = before.root === after.root && before.q === JZ.TYPES[after.type].family;
    if (same && !after.locked) return n.pitch;
    if (part === 'bass' && mod12(n.pitch - before.root) === 0) {
      return n.pitch + mod12(after.root - before.root + 6) - 6;
    }
    return nearestChordTone(n.pitch, after, n.pitch - 5, n.pitch + 5);
  }

  // 원래 악기로 역할을 찾은 다음, 같은 자리에 재즈 연주자를 배치한다.
  // 스타일이나 변주 번호를 참조하지 않아 리듬을 바꿔도 편성은 같다.
  function jazzProgram(t, index, section, line, programs) {
    const p = t.program;
    if (t.part === 'melody') {
      // 한 트랙에 선율과 화음이 함께 있으면 여러 음을 낼 수 있는 악기를 쓴다.
      if (line?.length && chordPlayer(p)) return p === 26 ? 0 : 26;
      return p >= 64 && p <= 67 ? 56 : programs.melody; // 색소폰 선율은 트럼펫으로
    }
    if (t.part !== 'comp' || section.get('comp') === index) return programs[t.part];
    // 두 번째 반주, 패드와 대선율도 독립된 파트로 남긴다.
    if (p >= 24 && p <= 31) return 26; // 재즈 기타
    if (p < 8) return 4; // 일렉트릭 피아노
    if ((p >= 8 && p <= 15) || p === 46) return 11; // 건반 타악기와 하프는 비브라폰
    if (p >= 40 && p <= 42) return [65, 66, 57][p - 40]; // 바이올린·비올라·첼로 → 알토·테너·트롬본
    if ((p >= 48 && p <= 51) || (p >= 61 && p <= 63)) return 61; // 합주 화음은 브라스 섹션
    if (chordLayer(p) || (p >= 16 && p <= 20)) return 16; // 합창과 패드는 오르간으로 이어 준다
    if (p >= 56 && p <= 60) return p === 56 || p === 59 ? 59 : 57;
    const pitch = line?.length ? line.reduce((sum, n) => sum + n.pitch, 0) / line.length : 60;
    return pitch < 55 ? 57 : pitch < 68 ? 65 : 71; // 트롬본, 알토 색소폰, 클라리넷
  }

  function planEnsemble(song, mode) {
    const tracks = sourceTracks(song, mode);
    const channels = new Set(tracks.map(t => t.channel));
    function add(id, name, part, program) {
      let channel = part === 'drums' ? 9 : 0;
      if (part !== 'drums') while (channel === 9 || channels.has(channel)) channel++;
      if (channel >= 16 || channels.has(channel)) return null;
      channels.add(channel);
      return tracks.push({ id, name, part, channel, program, isDrum: part === 'drums' }) - 1;
    }
    const lead = song.midiTracks ? leadOf(song) : mode === 'original' ? 0 : add('violin', '바이올린', 'melody', 40);
    // 원곡의 다른 성부, 같은 트랙의 내성, 여럿으로 나뉜 드럼을 각각 유지한다.
    const accompaniment = new Map();
    if (song.midiTracks || mode === 'original') {
      for (const n of [...song.accomp, ...(song.backing || [])]) {
        let i = song.midiTracks ? n.track : 1;
        if (song.midiTracks && n.program == null) {
          const comp = tracks.findIndex(t => t.part === 'comp');
          i = comp < 0 ? lead : comp;
        }
        if (!accompaniment.has(i)) accompaniment.set(i, []);
        accompaniment.get(i).push({ ...n, track: i, part: tracks[i].part === 'melody' ? 'comp' : tracks[i].part });
      }
    }

    // 연주 스타일과 관계없이 파트를 먼저 확정한다. 짧은 필인보다 자주 연주하는 반주 트랙을 우선한다.
    const activity = i => accompaniment.get(i)?.length ?? 0;
    const candidates = tracks.map((_, i) => i).sort((a, b) => activity(b) - activity(a));
    const section = new Map();
    const programs = JZ.partPrograms({ sound: JZ.BAND_SOUND });
    for (const [part, name] of [['comp', '컴핑'], ['bass', '베이스'], ['drums', '드럼']]) {
      let i = candidates.find(i => tracks[i].part === part && (part !== 'comp' || chordPlayer(tracks[i].program)));
      // 건반과 기타가 없으면 하프·현악 합주·패드가 화음 리듬을 받는다.
      if (i == null && part === 'comp') i = candidates.find(i => tracks[i].part === part && chordLayer(tracks[i].program));
      if (i == null && mode === 'band') i = add(part, name, part, programs[part]);
      // 원곡의 한 트랙에 양손이 함께 들어 있다면 같은 건반으로 반주한다.
      if (i == null && part === 'comp' && activity(lead) && chordPlayer(tracks[lead].program)) i = lead;
      if (i != null) section.set(part, i);
    }
    if (mode === 'band') {
      tracks.forEach((t, i) => {
        t.program = jazzProgram(t, i, section, accompaniment.get(i), programs);
        t.instrument = t.isDrum ? 'Drums' : JZ.GM_NAMES[t.program];
        t.changes = false;
      });
    }
    const canOrchestrate = mode === 'orchestra' && channels.size - Number(channels.has(9)) < 15;
    return { tracks, lead, accompaniment, section, add, canOrchestrate };
  }

  function ensemble(song, opts, players, { melody, rhythm, playSections, outOffset, timeline, chordAt }) {
    const { tracks, lead, accompaniment, section, add } = players;
    const notes = [];
    const sectionAt = makeChordAt(playSections);
    const offset = s => s.kind === 'headout' ? outOffset : 0;
    const sourceBeat = (s, t) => Math.max(0, t - s.start + offset(s));
    // 재즈 편성에서는 원본 프로그램 변경과 뱅크가 새 악기를 덮지 않도록 한다.
    const jazz = opts.mode === 'band';
    const voices = tracks.map(() => []);
    if (!jazz) {
      for (const line of [song.original, song.backing || []]) {
        for (const n of line) if (n.program != null) voices[n.track]?.push(n);
      }
    }
    const patches = voices.map(events => events.length ? makeChordAt(events.sort((a, b) => a.start - b.start)) : null);
    function play(n, track, s) {
      const t = tracks[track];
      if (jazz) {
        notes.push({ ...n, track, program: t.program, bank: 0 });
        return;
      }
      const preset = n.program == null ? patches[track]?.(sourceBeat(s, n.start)) : null;
      notes.push({ ...n, track, program: n.program ?? preset?.program ?? t.program, bank: n.bank ?? preset?.bank });
    }
    for (const n of melody) {
      const track = song.midiTracks && n.program != null ? n.track : lead;
      play(n, track, sectionAt(n.start));
    }

    // 기본 연주는 기존 반주를 살리고, 스타일을 고르면 같은 악기가 전 구간의 새 패턴을 연주한다.
    const arranged = new Set();
    const drumTrack = splitKit(accompaniment);
    for (const n of rhythm) {
      let i = n.part === 'drums' ? drumTrack(n.pitch) ?? section.get('drums') : section.get(n.part);
      // 피아노 반주 하나뿐인 편성은 저음과 화음을 한 트랙에 담는다.
      if (i == null && n.part === 'bass' && opts.mode === 'original') {
        const comp = section.get('comp');
        if (tracks[comp]?.program < 8) i = comp;
      }
      if (i == null || n.drum === 'pop' || (opts.style === 'plain' && tracks[i].source != null)) continue;
      arranged.add(i);
      play(n, i, sectionAt(n.start));
    }
    const before = makeChordAt(song.chords);
    for (const [i, line] of accompaniment) {
      const part = line[0].part;
      // 스타일 반주를 맡은 트랙에 원곡 리듬이 겹치지 않게 한다.
      if (arranged.has(i)) continue;
      const kept = JZ.ARR.thinComp(line, song.meter, song.bars * song.meter, opts);
      for (const s of playSections) {
        if (s.kind === 'intro') continue;
        const from = offset(s), to = from + s.bars * song.meter;
        for (const n of kept) {
          if (n.start < from || n.start >= to) continue;
          const start = s.start + n.start - from;
          const pitch = harmonize(n, part, before(n.start), chordAt(start));
          play({ ...n, pitch, start, dur: Math.min(n.dur, to - n.start) }, i, s);
        }
      }
    }
    if (players.canOrchestrate) orchestrate(add, notes, timeline, song.meter, opts, rhythm, chordAt);
    const counts = new Map();
    for (const n of notes) counts.set(n.track, (counts.get(n.track) || 0) + 1);
    tracks.forEach((t, i) => { t.count = counts.get(i) || 0; });
    const controls = [];
    if (song.midiControls?.length) {
      const active = new Set(tracks.filter(t => t.source != null && t.count).map(t => t.channel));
      for (const s of playSections) {
        const from = offset(s), to = s.kind === 'intro' ? 0 : from + s.bars * song.meter;
        for (const c of JZ.controlWindow(song.midiControls, from, to, s.start)) {
          if (active.has(c.channel)) controls.push(c);
        }
      }
    }
    return { notes, tracks, controls };
  }

  // 현은 가까운 전위로 이어 주고, 저음은 근음과 5도, 관악기는 악구의 끝에 응답한다.
  function orchestrate(add, notes, chords, meter, opts, rhythm, chordAt) {
    const strings = add('strings', '현악 합주', 'comp', 48);
    const cello = add('cello', '첼로', 'bass', 42);
    const flute = add('flute', '플루트', 'comp', 73);
    const horn = add('horn', '호른', 'comp', 60);
    const harp = add('harp', '하프', 'comp', 46);
    function emit(track, pitch, start, dur, vel) {
      if (track != null && dur > 0) notes.push({ track, part: track === cello ? 'bass' : 'comp', pitch, start, dur, vel });
    }
    const near = (pitch, pc) => pitch + mod12(pc - pitch + 6) - 6;
    const density = opts.density ?? 1;
    // 현악 합주와 첼로가 화음과 베이스의 리듬을 맡고 하프가 강세를 화음으로 짚는다.
    for (const n of rhythm) {
      const { pitch, start, dur, vel } = n;
      if (n.part === 'comp') emit(strings, pitch, start, dur, vel * 0.7);
      else if (n.part === 'bass') emit(cello, pitch < 36 ? pitch + 12 : pitch, start, dur, vel * 0.64);
      else if (['kick', 'snare', 'rim'].includes(n.drum)) {
        const c = chordAt(start);
        const tone = n.drum === 'kick' ? 0 : JZ.TYPES[c.type].tones[2];
        emit(harp, near(n.drum === 'kick' ? 60 : 71, c.root + tone), start,
          Math.min(0.8, c.start + c.dur - start), vel * (0.3 + 0.25 * density));
      }
    }
    let previous = [53, 60, 67];
    for (const c of chords) {
      const { start, dur, root } = c;
      const tones = JZ.TYPES[c.type].tones;
      const bar = Math.floor(start / meter);
      const swell = 0.75 + 0.25 * Math.sin(Math.PI * (bar % 4) / 4);
      const triad = tones.slice(0, 3).map(iv => root + iv);
      if (bar % 4 === 0 || c === chords.at(-1)) emit(horn, near(56, triad[1]), start, dur * 0.84, 0.36);
      if (bar % 2 || c.kind === 'intro') {
        const t = start + dur * 0.5;
        emit(flute, near(77, triad[2]), t, dur * 0.23, 0.39);
        emit(flute, near(75, triad[1]), t + dur * 0.25, dur * 0.24, 0.34);
      }
      if (rhythm.length) continue;
      // 세 전위 중 직전 화음에서 총 이동 거리가 가장 작은 보이싱을 고른다.
      let best, cost = Infinity;
      for (let k = 0; k < 3; k++) {
        const pitches = previous.map((p, i) => near(Math.round((p + 52 + 7 * i) / 2), triad[(i + k) % 3]));
        const distance = pitches.reduce((sum, p, i) => sum + Math.abs(p - previous[i]), 0);
        if (pitches[0] < pitches[1] && pitches[1] < pitches[2] && distance < cost) {
          best = pitches;
          cost = distance;
        }
      }
      previous = best || triad.map(p => 53 + mod12(p - 53)).sort((a, b) => a - b);
      for (const pitch of previous) emit(strings, pitch, start, dur * 0.98, 0.43 * swell);
      const step = dur >= 3 && density > 0.4 ? dur / 2 : dur;
      emit(cello, near(43, root), start, step * 0.9, 0.49 * swell);
      if (step < dur) emit(cello, near(47, triad[2]), start + step, step * 0.84, 0.38);
      const arp = [previous[0], previous[1], previous[2], previous[1] + 12];
      for (let j = 0; j < 1 + Math.round(density * 3) && j * 0.5 < dur; j++) {
        emit(harp, arp[j], start + j * 0.5, Math.min(1.4, dur - j * 0.5), 0.39 * swell);
      }
    }
  }

  Object.assign(JZ.ARR, { ensemble, planEnsemble, sourceTracks });
})(typeof window !== 'undefined' ? window : globalThis);
