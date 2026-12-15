// 구간의 양 끝에 걸친 음과 코드만 잘라 원본 시간축을 보존한다. 마디 범위는 [first, last).
(function (root) {
  const JZ = root.JZ;
  function clip(events, from, to, at = from) {
    const out = [];
    for (const event of events) {
      const start = Math.max(event.start, from);
      const dur = Math.min(event.start + event.dur, to) - start;
      if (dur > 1e-6) out.push({ ...event, start: at + start - from, dur });
    }
    return out;
  }

  function update(song, changes) {
    const edited = { ...song, ...changes, edited: true };
    edited.original = [...edited.melody, ...edited.accomp];
    return edited;
  }

  function recomposeRange(song, first, last, mood, seed) {
    const from = first * song.meter, to = last * song.meter;
    const phrase = JZ.writePhrase(song, first, last, mood, seed);
    if (song.midiTracks) {
      const voiceAt = JZ.ARR.makeChordAt(song.melody.filter(n => n.program != null));
      for (const n of phrase) {
        const source = voiceAt(n.start);
        if (source) Object.assign(n, { track: source.track, program: source.program, bank: source.bank });
      }
    }
    const melody = clip(song.melody, 0, from).concat(phrase, clip(song.melody, to, Infinity));
    return update(song, { melody });
  }

  function transposeRange(song, first, last, delta) {
    const from = first * song.meter, to = last * song.meter;
    const transpose = c => ({ ...c, root: JZ.mod12(c.root + delta) });
    const shift = n => {
      let pitch = n.pitch + delta;
      while (pitch < 21) pitch += 12;
      while (pitch > 108) pitch -= 12;
      return { ...n, pitch };
    };
    const range = (events, fn) => clip(events, 0, from)
      .concat(clip(events, from, to).map(fn), clip(events, to, Infinity));
    const overrides = { ...song.overrides };
    for (let i = first; i < last; i++) if (overrides[i]) overrides[i] = overrides[i].map(transpose);
    const key = first === 0 && last === song.bars ? { ...song.key, tonic: JZ.mod12(song.key.tonic + delta) } : song.key;
    return update(song, {
      melody: range(song.melody, shift), accomp: range(song.accomp, shift),
      chords: range(song.chords, transpose), overrides, key,
    });
  }

  function sectionsOf(song) {
    if (song.structure) return song.structure;
    if (song.composed) return song.composed.sections;
    return Array.from({ length: Math.ceil(song.bars / 8) }, (_, i) => ({
      name: '구간 ' + (i + 1), start: i * 8 * song.meter, bars: Math.min(8, song.bars - i * 8),
    }));
  }

  // 섹션의 음표, 코드, 사용자가 고정한 코드 번호가 함께 이동한다.
  function assemble(song, pieces) {
    const { meter } = song;
    const structure = [], melody = [], accomp = [], backing = [], midiControls = [], chords = [], overrides = {};
    let bars = 0;
    for (const { source, section } of pieces) {
      const at = bars * meter, from = section.start, to = from + section.bars * meter;
      structure.push({ ...section, start: at });
      for (const [key, target] of [['melody', melody], ['accomp', accomp], ['chords', chords]]) {
        for (const item of clip(source[key], from, to, at)) target.push(item);
      }
      if (source.backing) for (const item of clip(source.backing, from, to, at)) backing.push(item);
      if (source.midiControls) {
        for (const c of JZ.controlWindow(source.midiControls, from, to, at)) midiControls.push(c);
      }
      for (let i = 0; i < section.bars; i++) {
        const group = source.overrides?.[from / meter + i];
        if (group) overrides[bars + i] = group;
      }
      bars += section.bars;
    }
    if (!melody.length) throw new Error('멜로디가 있는 구간을 하나 이상 남겨 주세요.');
    if (bars > 4096) throw new Error('4,096마디까지 편집할 수 있습니다.');
    const result = update(song, { structure, melody, accomp, chords, overrides, bars });
    if (song.backing) result.backing = backing;
    if (song.midiControls) result.midiControls = midiControls;
    if (song.composed) result.composed = { ...song.composed, sections: structure, form: structure.map(s => s.name).join('') };
    return result;
  }

  function orderSections(song, order) {
    const sections = sectionsOf(song);
    return assemble(song, order.map(i => ({ source: song, section: sections[i] })));
  }

  function extendSong(song, mood, seed) {
    const addition = JZ.compose({ mood, ...song.key, seed, bars: 8, meter: song.meter, tempo: song.bpm });
    const section = { name: JZ.COMPOSE_MOODS[mood].name, start: 0, bars: 8 };
    const result = assemble(song, [...sectionsOf(song).map(s => ({ source: song, section: s })), { source: addition, section }]);
    // 기존 마지막 음에서 자연스럽게 이어지는 음역으로 새 프레이즈를 작성한다.
    return recomposeRange(result, song.bars, result.bars, mood, seed);
  }

  Object.assign(JZ, { recomposeRange, transposeRange, sectionsOf, orderSections, extendSong });
})(typeof window !== 'undefined' ? window : globalThis);
