// 프로젝트는 버전이 있는 JSON 앞부분과 선택적인 원본 오디오 또는 MIDI 파일로 구성한다.
// 오디오를 base64로 복제하거나 편곡을 다시 직렬화하지 않는다.
(function (root) {
  const JZ = root.JZ;
  const magic = 'MGEN1';
  const has = (map, key) => typeof key === 'string' && Object.hasOwn(map, key);
  const between = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi;
  const integer = (x, lo, hi) => Number.isInteger(x) && between(x, lo, hi);
  function check(value) {
    if (!value) throw new Error('지원하지 않거나 손상된 MusicGen 프로젝트입니다.');
  }

  function packProject(data, sourceFile = null) {
    const json = new TextEncoder().encode(JSON.stringify(data));
    const len = new DataView(new ArrayBuffer(4));
    len.setUint32(0, json.length, true);
    return new Blob([magic, len.buffer, json, sourceFile || ''], { type: 'application/octet-stream' });
  }

  function validateVoices(voices, tracks) {
    check(has(JZ.SOUND_SETS, voices.sourceSet));
    if (voices.ensembleSet != null) check(has(JZ.SOUND_SETS, voices.ensembleSet));
    voices.ensemble ??= {};
    const ensemble = new Set([...JZ.extraParts, ...tracks.map((_, i) => 'track' + i)]);
    for (const [scope, keys] of [['piano', new Set(['melody', 'comp'])], ['band', new Set(Object.keys(JZ.defaultMix()))],
      ['source', null], ['ensemble', ensemble]]) {
      const settings = voices[scope];
      check(settings && typeof settings === 'object' && !Array.isArray(settings));
      for (const [key, choice] of Object.entries(settings)) {
        check(keys ? keys.has(key) : String(+key) === key && integer(+key, 0, tracks.length - 1));
        check(choice && typeof choice === 'object' && !Array.isArray(choice));
        if (choice.program != null) check(integer(choice.program, 0, 127));
        if (choice.jazzProgram != null) {
          check(scope === 'ensemble' && key.startsWith('track') && integer(choice.jazzProgram, 0, 127));
        }
        if (choice.set != null) check(has(JZ.SOUND_SETS, choice.set));
      }
    }
  }

  function validateNotes(notes, max) {
    check(Array.isArray(notes) && notes.length > 0);
    for (const n of notes) {
      check(integer(n.pitch, 0, 127) && between(n.vel, 0, 1) && between(n.start, 0, max)
        && between(n.dur, 0.000001, max) && integer(n.track, 0, 65535));
      if (n.timingOffset != null) check(between(n.timingOffset, -1, 1));
      if (n.program != null) check(integer(n.program, 0, 127));
      if (n.bank != null) check(integer(n.bank, 0, 16383));
    }
  }

  // 예전 프로젝트의 네 역할별 지정값은 해당 원곡 트랙 한 곳에만 이어 붙인다.
  function migrateMidi(data) {
    const { song, input, voices, mix } = data;
    if (song.edited) {
      for (const line of [song.original, song.melody, song.accomp]) {
        for (const n of line) n.program ??= input.tracks[n.track]?.program;
      }
      if (!song.structure && input.tempos) {
        const source = JZ.analyze(input);
        song.backing = source.backing.filter(n => n.start < song.bars * song.meter);
        song.midiControls = source.midiControls;
      }
    }
    const tracks = JZ.ARR.sourceTracks(song, 'band');
    for (const [part, choice] of Object.entries(voices.band)) {
      const t = tracks.find(t => t.part === part);
      if (t || part !== 'melody') voices.ensemble[t?.id || part] = choice;
    }
    for (const t of tracks) mix[JZ.mixKey(t)] ??= { ...mix[t.part] };
  }

  // 예전 파일은 편성마다 다른 값을 저장했다. 저장 당시 들리던 스타일 하나만 이어받는다.
  function restoreStyle({ opts, mode, source, voices, song }) {
    check(has(JZ.ENSEMBLE_STYLES, opts.style));
    if (opts.pianoTechnique == null) {
      check(has(JZ.PIANO_GENRES, opts.genre));
      for (const key of ['originalStyle', 'orchestraStyle']) {
        if (opts[key] != null) check(has(JZ.ENSEMBLE_STYLES, opts[key]));
      }
      opts.pianoTechnique = 'auto';
      if (mode === 'original' || mode === 'orchestra') opts.style = opts[mode + 'Style'] || 'plain';
      if (mode === 'piano') {
        const shared = { swing: 'swing', bossa: 'bossa', rnb: 'rnb', jazzballad: 'ballad' };
        opts.style = shared[opts.genre] || 'plain';
        if (opts.style === 'plain') opts.pianoTechnique = opts.genre;
      }
      if (mode === 'band') {
        // 기존 스타일이 정해 주던 악기는 고정 배정으로 옮긴다. 직접 고른 악기와 원곡 트랙은 우선한다.
        const oldPrograms = {
          bossa: { comp: 24 }, rnb: { melody: 4, comp: 4, bass: 33 }, lofi: { melody: 4, comp: 4, bass: 38 },
          funk: { melody: 4, comp: 7, bass: 33 }, poprock: { comp: 25, bass: 33 }, reggae: { melody: 4, comp: 27, bass: 33 },
        }[opts.style];
        const parts = source === 'midi' ? JZ.ARR.planEnsemble(song, mode).tracks : null;
        for (const [part, program] of Object.entries(oldPrograms || {})) {
          if (parts && !parts.some(t => t.id === part)) continue;
          const settings = parts ? voices.ensemble : voices.band;
          settings[part] ??= {};
          settings[part].program ??= program;
        }
      }
    }
    check(opts.pianoTechnique === 'auto' || has(JZ.PIANO_GENRES, opts.pianoTechnique));
    delete opts.genre;
    delete opts.originalStyle;
    delete opts.orchestraStyle;
  }

  function validateSong(song) {
    check(integer(song.bars, 1, 4096) && [3, 4].includes(song.meter));
    const length = song.bars * song.meter;
    validateNotes(song.melody, length);
    validateNotes(song.original, length);
    check(Array.isArray(song.accomp) && integer(song.key.tonic, 0, 11) && ['major', 'minor'].includes(song.key.mode));
    if (song.accomp.length) validateNotes(song.accomp, length);
    if (song.backing != null) {
      check(Array.isArray(song.backing));
      if (song.backing.length) validateNotes(song.backing, length);
    }
    if (song.midiControls != null) {
      check(Array.isArray(song.midiControls));
      for (const c of song.midiControls) {
        check(between(c.beat, 0, 1e8) && integer(c.channel, 0, 15)
          && [7, 10, 11, 64, 91, 93].includes(c.cc) && integer(c.value, 0, 127));
      }
    }
    check(Array.isArray(song.melodyTracks) && song.melodyTracks.every(id => integer(id, 0, 65535)));
    check(Array.isArray(song.trackRanking) && song.trackRanking.every(t => integer(t.id, 0, 65535)));
    let end = 0;
    for (const c of song.chords) {
      check(c.start === end && between(c.dur, 0.01, length) && integer(c.root, 0, 11) && has(JZ.BASE, c.q));
      end += c.dur;
    }
    check(end === length);
    const sections = JZ.sectionsOf(song);
    let start = 0;
    for (const s of sections) {
      check(s.start === start && integer(s.bars, 1, song.bars) && typeof s.name === 'string');
      start += s.bars * song.meter;
    }
    check(start === length);
    for (const [key, group] of Object.entries(song.overrides || {})) {
      check(String(Number(key)) === key && integer(+key, 0, song.bars - 1) && Array.isArray(group) && [1, 2].includes(group.length));
      for (const c of group) check(integer(c.root, 0, 11) && has(JZ.TYPES, c.type));
    }
  }

  async function readProject(file) {
    const head = await file.slice(0, 9).arrayBuffer();
    check(head.byteLength === 9 && new TextDecoder().decode(head.slice(0, 5)) === magic);
    const offset = 9 + new DataView(head).getUint32(5, true);
    check(offset <= file.size);
    const data = JSON.parse(await file.slice(9, offset).text());
    if (data.source === 'midi' && file.size > offset) {
      data.midiFile = file.slice(offset, file.size, 'audio/midi');
      data.input = JZ.importMidi(new Uint8Array(await data.midiFile.arrayBuffer()), data.input.name);
    } else data.midiFile = null;
    const { source, input, opts, eq, mix, mode, seed, setKey, track } = data;
    check(['composed', 'audio', 'midi', 'demo'].includes(source) && has(JZ.MODES, mode));
    check(has(JZ.SOUND_SETS, setKey));
    check(integer(seed, 1, 1e9) && between(opts.impro, 0, 1) && between(opts.swing, 0, 1)
      && integer(opts.tempo, 50, 270) && ['basic', 'tension', 'reharm'].includes(opts.harmony)
      && ['head', 'solo'].includes(opts.form) && ['auto', 'two', 'walk'].includes(opts.bass));
    for (const key of ['preserve', 'rhythm', 'humanize', 'density']) {
      if (opts[key] != null) check(between(opts[key], 0, 1));
    }
    if (opts.difficulty != null) check(['beginner', 'intermediate', 'advanced'].includes(opts.difficulty));
    if (opts.handSpan != null) check([0, 9, 12, 16].includes(opts.handSpan));
    if (opts.pedal != null) check(typeof opts.pedal === 'boolean');
    check(Array.isArray(eq.bands) && eq.bands.length === JZ.EQ_DEFAULT_BANDS.length);
    eq.bands = eq.bands.map((b, i) => {
      check(between(b.freq, 20, 20000) && between(b.gain, -15, 15) && between(b.q, 0.3, 8));
      return { ...JZ.EQ_DEFAULT_BANDS[i], freq: b.freq, gain: b.gain, q: b.q };
    });
    const defaults = JZ.defaultMix();
    for (const key of Object.keys({ ...defaults, ...mix })) {
      check(has(defaults, key) || JZ.extraParts.includes(key) || /^ch([0-9]|1[0-5])$/.test(key));
      const m = mix[key];
      check(between(m.db, -36, 12) && between(m.pan, -100, 100) && between(m.reverb, 0, 200)
        && typeof m.solo === 'boolean' && typeof m.on === 'boolean');
    }
    check(integer(data.loop.from, 1, 100000) && integer(data.loop.to, data.loop.from, 100000));
    const src = source === 'composed' ? data.song : input;
    check(typeof src.name === 'string' && between(src.bpm, 1, 1000000));
    if (source === 'composed') {
      check(has(JZ.COMPOSE_MOODS, data.composeOpts.mood));
      check(data.song.composed && has(JZ.COMPOSE_MOODS, data.song.composed.mood));
      data.input = null;
    } else {
      validateNotes(input.notes, 1e8);
      check(Array.isArray(input.tracks) && input.notes.every(n => n.track < input.tracks.length));
      if (source === 'midi') {
        input.source = 'midi';
        for (const [i, t] of input.tracks.entries()) {
          check(t && (t.channel == null || integer(t.channel, 0, 15)) && (t.program == null || integer(t.program, 0, 127)));
          t.channel ??= t.isDrum ? 9 : i % 15 + (i % 15 >= 9 ? 1 : 0);
          t.program ??= 0;
        }
        for (const t of input.tempos || []) check(between(t.beat, 0, 1e8) && between(t.bpm, 1, 6e7));
        for (const c of input.controls || []) {
          check(between(c.beat, 0, 1e8) && integer(c.channel, 0, 15));
          check(c.cc == null ? integer(c.bend, 0, 16383) : integer(c.cc, 0, 127) && integer(c.value, 0, 127));
        }
      }
      check(track === 'auto' || (String(Number(track)) === track && integer(Number(track), 0, input.tracks.length - 1)));
      for (const s of input.timeSigs || []) check(between(s.beat, 0, 1e8) && integer(s.num, 1, 255) && integer(s.den, 1, 65536));
      const sourceInput = source === 'audio' ? JZ.retimeAudio(input, data.grid) : input;
      if (!data.song?.edited) data.song = JZ.analyze(sourceInput, { melodyTrack: track === 'auto' ? undefined : Number(track) });
      else check(data.song.name === input.name && data.song.bpm === Math.round(sourceInput.bpm));
      if (source === 'audio') data.song.grid = data.grid;
      data.song.overrides = data.overrides;
    }
    const legacy = !data.voices?.ensemble;
    data.voices ??= JZ.defaultVoices();
    validateVoices(data.voices, source === 'midi' ? input.tracks : []);
    validateSong(data.song);
    if (source === 'midi') {
      data.song.midiTracks = input.tracks;
      if (legacy) migrateMidi(data);
      check(data.song.melodyTracks.every(i => i < input.tracks.length));
      for (const line of [data.song.melody, data.song.accomp, data.song.backing || []]) {
        check(line.every(n => n.program == null || n.track < input.tracks.length));
      }
    } else delete data.song.midiTracks;
    restoreStyle(data);
    data.audio = data.audioFile = null;
    if (source === 'audio') {
      check(file.size > offset);
      data.audioFile = file.slice(offset);
      data.audio = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await data.audioFile.arrayBuffer());
    }
    return data;
  }

  Object.assign(JZ, { packProject, readProject });
})(typeof window !== 'undefined' ? window : globalThis);
