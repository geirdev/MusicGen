const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const combo = require('./midi-fixture.cjs');
const blue = require('node:fs').readFileSync(require.resolve('../samples/Blue Hour.mid'));

function layeredSong() {
  const file = MidiFile.parseMidi(combo());
  file.header.format = 1;
  for (const [channel, program, pitch, name] of [[6, 48, 56, 'Strings'], [7, 26, 53, 'Guitar'],
    [13, 4, 48, 'Keys'], [0, 73, 110, 'Flute'], [9, 32, 49, 'Crash']]) {
    file.tracks.push([
      { type: 'trackName', text: name, deltaTime: 0 },
      { type: 'controller', controllerType: 0, value: channel === 6 ? 8 : 0, channel, deltaTime: 0 },
      { type: 'programChange', channel, programNumber: program, deltaTime: 0 },
      { type: 'noteOn', channel, noteNumber: pitch, velocity: 65, deltaTime: 0 },
      { type: 'noteOff', channel, noteNumber: pitch, velocity: 0, deltaTime: 480 },
      { type: 'endOfTrack', deltaTime: 0 },
    ]);
  }
  return JZ.importMidi(Uint8Array.from(MidiFile.writeMidi(file)), 'Layers');
}
const identity = t => [t.name, t.channel, t.program, !!t.isDrum];
const partIdentity = t => [t.name, t.channel, !!t.isDrum];
const programs = (arr, track) => [...new Set(arr.notes.filter(n => n.track === track).map(n => n.program))];

test('each ensemble keeps all parts, with fixed jazz patches only in the band', () => {
  const input = layeredSong();
  const song = JZ.analyze(input);
  const saved = structuredClone(song);
  for (const mode of ['original', 'band', 'orchestra']) {
    for (const style of Object.keys(JZ.STYLES)) {
      const a = JZ.arrange(song, { mode, style, form: 'solo', density: 0, seed: 281 });
      const compare = mode === 'band' ? partIdentity : identity;
      assert.deepEqual(a.tracks.slice(0, input.tracks.length).map(compare), input.tracks.map(compare));
      if (mode === 'band') {
        assert.deepEqual(a.tracks.map(t => t.program), [56, 32, 32, 61, 0, 4, 71, 32]);
        assert.ok(a.tracks.every(t => !t.changes));
        assert.ok(a.notes.every(n => !n.bank && n.program === a.tracks[n.track].program));
      } else {
        assert.ok(a.notes.filter(n => n.track === 3).every(n => n.bank === 1024));
      }
      if (mode === 'original') assert.equal(a.tracks.length, input.tracks.length);
      for (const [i, tr] of a.tracks.entries()) {
        assert.ok(tr.count, mode + ' lost track ' + i);
        if (i < input.tracks.length) assert.deepEqual(programs(a, i), i || mode === 'band' ? [tr.program] : [65, 40]);
      }
      assert.ok(a.notes.every(n => n.start >= 0 && n.dur > 0 && n.start + n.dur <= a.total));
      assert.ok(a.notes.some(n => n.track === 7 && n.pitch === 49 && n.part === 'drums'));
    }
  }
  assert.deepEqual(song, saved);
  const solo = JZ.arrangePiano(song);
  assert.deepEqual(new Set(solo.notes.map(n => n.part)), new Set(['melody', 'comp']));
  assert.equal(solo.tracks, undefined);
});

test('changing form, editing sections and clock scaling carry melody patches and percussion together', () => {
  const song = JZ.analyze(JZ.importMidi(blue, 'Blue Hour'));
  const repeated = JZ.orderSections(song, [0, 0]);
  assert.equal(repeated.backing.length, 2 * song.backing.length);
  for (const factor of [0.5, 1, 2]) {
    const a = JZ.arrange(JZ.rescale(repeated, factor), { form: 'head', humanize: 0, swing: 0, preserve: 1 });
    assert.equal(a.ensemble, 'original');
    assert.equal(a.headStart, 0);
    const lead = a.notes.filter(n => n.track === 0);
    assert.deepEqual(lead.map(n => n.program), repeated.melody.map(n => n.program));
    assert.deepEqual(a.notes.filter(n => n.part === 'drums').map(n => n.start),
      repeated.backing.map(n => n.start * factor));
  }
});

test('original solo stays solo and orchestral sections have individual, playable lines', () => {
  const single = require('node:fs').readFileSync(require.resolve('../samples/twinkle_piano_one_track.mid'));
  const song = JZ.analyze(JZ.importMidi(single, 'Solo'));
  assert.equal(JZ.arrange(song).tracks.length, 1);
  const a = JZ.arrange(JZ.analyze(JZ.demoInput('river')), { mode: 'orchestra' });
  assert.deepEqual(a.tracks.map(t => t.program), [40, 48, 42, 73, 60, 46]);
  assert.ok(a.tracks.every(t => t.count > 0));
  assert.ok(!a.notes.some(n => n.part === 'drums'));
  assert.equal(new Set(a.tracks.map(t => t.channel)).size, a.tracks.length);
});

test('arranged MIDI and playback agree on names, channels, banks, kit, changes and overrides', () => {
  const input = layeredSong();
  const a = JZ.arrange(JZ.analyze(input), { mode: 'original', form: 'solo', seed: 21 });
  const voices = JZ.defaultVoices();
  const player = new JZ.Player();
  function check(muted = {}) {
    JZ.syncEnsemble(a, voices);
    const events = player._events(a).filter(n => !muted[n.mix]);
    const file = JZ.importMidi(JZ.exportMidi(a, muted), 'Arrangement');
    const tracks = a.tracks.filter(t => !muted[JZ.mixKey(t)]);
    assert.deepEqual(file.tracks.map(t => t.channel), tracks.map(t => t.channel));
    assert.deepEqual(file.tracks.slice(3).map(t => t.name), tracks.slice(3).map(t => t.name));
    for (const [i, t] of tracks.entries()) {
      const played = events.filter(n => n.track === a.tracks.indexOf(t));
      const written = file.notes.filter(n => n.track === i);
      assert.deepEqual(written.map(n => [n.pitch, n.program, n.bank || 0]),
        played.map(n => [n.pitch, n.voice.program, n.voice.midiBank]));
    }
    return events;
  }
  let notes = check();
  assert.ok(notes.every(n => n.voice.bank === 'gs'));
  assert.deepEqual([...new Set(notes.filter(n => !n.track).map(n => n.voice.program))], [65, 40]);
  voices.source[0] = { program: 0, set: 'studio' };
  voices.source[2] = { program: 40 };
  notes = check({ ch7: true });
  assert.ok(notes.filter(n => !n.track).every(n => n.sample?.voice === 'c5'));
  assert.ok(notes.filter(n => n.track === 2).every(n => n.voice.program === 40));
  voices.ensemble.track0 = { program: 60, set: 'gs' };
  notes = check();
  assert.ok(notes.filter(n => !n.track).every(n => n.voice.program === 60 && n.voice.bank === 'gs'));
  assert.deepEqual(voices.source[0], { program: 0, set: 'studio' });
  assert.deepEqual(input, layeredSong());
});

test('a new sound library can be selected for the arrangement without replacing original programs', () => {
  const a = JZ.arrange(JZ.analyze(JZ.importMidi(blue, 'Blue Hour')), { mode: 'orchestra' });
  const voices = JZ.defaultVoices();
  voices.source[2] = { set: 'studio' };
  JZ.syncEnsemble(a, voices);
  const bytes = JZ.exportMidi(a);
  voices.ensembleSet = 'fluid';
  JZ.syncEnsemble(a, voices);
  const notes = new JZ.Player()._events(a);
  assert.ok(notes.filter(n => !n.track).every(n => n.voice.bank.startsWith('FluidR3_GM/')));
  assert.ok(notes.filter(n => n.track === 2).every(n => n.voice.key === 'studio'));
  assert.deepEqual(JZ.exportMidi(a), bytes);
  assert.deepEqual(programs(a, 0), [66, 59]);
  assert.equal(voices.sourceSet, 'gs');
});

test('MIDI channel controls follow the section, tempo, kit and newly composed lead', () => {
  const input = JZ.importMidi(blue, 'Blue Hour');
  input.controls.push({ channel: 1, cc: 64, value: 127, beat: 1 }, { channel: 1, cc: 64, value: 0, beat: 3 });
  const song = JZ.analyze(input);
  const next = JZ.recomposeRange(song, 0, song.bars, 'dreamy', 133);
  const a = JZ.arrange(JZ.rescale(JZ.orderSections(next, [0, 0]), 2),
    { form: 'head', tempo: 120, swing: 0, humanize: 0 });
  assert.deepEqual(programs(a, 0), [66, 59]);
  const out = JZ.importMidi(JZ.exportMidi(a), 'Reopened');
  assert.deepEqual(out.controls.filter(c => c.cc === 64).map(c => [c.beat, c.value]), [[0, 0], [2, 127], [6, 0],
    [64, 0], [66, 127], [70, 0]]);
  assert.deepEqual(out.controls.filter(c => c.beat === 0 && c.cc === 7).map(c => c.value), [106, 93, 110, 78]);
  assert.ok(a.controls.every(c => c.time === c.beat / 2));
  const notes = [{ voice: { channel: 1 }, start: 3, pitch: 71, dur: 1 }];
  JZ.gm.sustainSamples(notes, a.controls, a.total);
  assert.equal(notes[0].dur, 3);
});

test('a fully occupied MIDI file keeps every part without a silent orchestral intro', () => {
  const tracks = Array.from({ length: 16 }, (_, channel) => ({
    name: channel ? 'Section ' + channel : 'Melody', program: channel + 32, channel, isDrum: channel === 9,
  }));
  const notes = tracks.flatMap((t, track) => Array.from({ length: 8 }, (_, start) => ({
    pitch: track === 9 ? 42 : 76 - track, start, dur: 0.5, vel: 0.7, track, program: t.program,
  })));
  const song = JZ.analyze({ name: 'Full', bpm: 120, tracks, notes, tempos: [] }, { melodyTrack: 0 });
  const a = JZ.arrange(song, { mode: 'orchestra', form: 'head' });
  assert.equal(a.headStart, 0);
  assert.ok(a.notes[0].start < 0.05);
  assert.deepEqual(a.tracks.map(identity), tracks.map(identity));
  assert.deepEqual(JZ.importMidi(JZ.exportMidi(a), 'Full').tracks.map(identity), tracks.map(identity));
});

test('overlapping notes on two tracks sharing a channel release on their own tracks', () => {
  const track = dur => [
    { deltaTime: 0, type: 'noteOn', channel: 3, noteNumber: 68, velocity: 80 },
    { deltaTime: dur, type: 'noteOff', channel: 3, noteNumber: 68, velocity: 0 },
    { deltaTime: 0, type: 'endOfTrack' },
  ];
  const bytes = MidiFile.writeMidi({ header: { format: 1, ticksPerBeat: 480 }, tracks: [track(960), track(240)] });
  const input = JZ.importMidi(Uint8Array.from(bytes), 'Unison');
  assert.deepEqual(input.notes.map(n => n.dur), [2, 0.5]);
});

test('the two pitch ranges in audio transcription are not a MIDI ensemble', () => {
  const input = JZ.demoInput('fly');
  input.source = 'audio';
  input.tracks.forEach(t => { t.program = 0; });
  const song = JZ.analyze(input);
  assert.equal(song.midiTracks, undefined);
  assert.equal(JZ.arrange(song).ensemble, undefined);
});

test('the same 15 MIDI parts play the groove through the theme, reprise and ending in every ensemble', () => {
  const input = JZ.importMidi(blue, 'Blue Hour');
  // Keep the original rhythm section and add eleven distinct supporting tracks.
  for (const [i, program] of [40, 41, 42, 48, 49, 52, 56, 60, 68, 73, 89].entries()) {
    const track = input.tracks.length;
    input.tracks.push({ name: JZ.GM_NAMES[program], channel: i < 6 ? i + 3 : i + 4, program, count: 2 });
    for (const start of [0, 16]) input.notes.push({ track, program, pitch: 52 + i, start, dur: 3, vel: 0.4 });
  }
  const song = JZ.analyze(input, { melodyTrack: 0 });
  for (const [style, form] of [['rnb', 'solo'], ['rnb', 'head'], ['reggae', 'head'], ['swing', 'solo']]) {
    const { swing, harmony } = JZ.STYLES[style];
    const opts = { mode: 'band', style, form, swing, harmony, humanize: 0, seed: 7 };
    // Assigning a different ensemble must keep the exact seeded rhythm for existing players.
    const band = JZ.arrange({ ...song, midiTracks: undefined }, opts);
    const line = notes => notes.map(n => [n.start, n.dur, n.pitch]);
    for (const mode of ['original', 'band', 'orchestra']) {
      const a = JZ.arrange(song, { ...opts, mode });
      const compare = mode === 'band' ? partIdentity : identity;
      assert.deepEqual(a.tracks.slice(0, 15).map(compare), input.tracks.map(compare));
      assert.equal(a.tracks.length, mode === 'orchestra' ? 16 : 15);
      assert.ok(a.tracks.every(t => t.count));
      if (mode === 'band') {
        const exported = JZ.importMidi(JZ.exportMidi(a), 'Big band');
        assert.deepEqual(exported.tracks.map(partIdentity), input.tracks.map(partIdentity));
        assert.deepEqual(exported.tracks.map(t => t.program),
          [56, 0, 32, 32, 65, 66, 57, 61, 61, 16, 59, 57, 65, 65, 16]);
      }
      for (const [track, part] of [[1, 'comp'], [2, 'bass'], [3, 'drums']]) {
        const actual = a.notes.filter(n => n.track === track);
        const expected = band.notes.filter(n => n.part === part);
        assert.deepEqual(line(actual), line(expected), [mode, style, form, part].join(' '));
      }
    }
  }
});

test('R&B follows the active chord track and routes a split kick and snare without doubling the old beat', () => {
  const input = JZ.importMidi(blue, 'Split kit');
  input.tracks.push(input.tracks[1], { ...input.tracks[3], name: 'Kick' }, { ...input.tracks[3], name: 'Snare' });
  input.tracks[1] = { name: 'Guitar fill', program: 26, count: 1, channel: 6 };
  for (const n of input.notes) {
    if (n.track === 1) n.track = 4;
    if (n.track === 3 && n.pitch === 36) n.track = 5;
    if (n.track === 3 && (n.pitch === 37 || n.pitch === 38)) n.track = 6;
  }
  input.notes.push({ start: 0, dur: 1, pitch: 62, track: 1, program: 26, vel: 0.5 });
  const song = JZ.analyze(input, { melodyTrack: 0 });
  const opts = { mode: 'band', style: 'rnb', form: 'solo', tempo: 98, swing: 0.18, humanize: 0 };
  const a = JZ.arrange(song, opts);
  const band = JZ.arrange({ ...song, midiTracks: undefined }, opts);
  assert.ok(a.tracks.every(t => t.count));
  const events = line => line.map(n => [n.start, n.pitch]);
  for (const [id, use] of [[4, n => n.part === 'comp'], [5, n => n.drum === 'kick'], [6, n => n.drum === 'snare']]) {
    assert.deepEqual(events(a.notes.filter(n => n.track === id)), events(band.notes.filter(use)));
  }
  assert.deepEqual(events(a.notes.filter(n => n.part === 'drums')), events(band.notes.filter(n => n.part === 'drums')));
  assert.deepEqual(programs(a, 1), [26]);
});

test('the rhythm reaches a single piano track and a drum-free orchestra without adding a kit', () => {
  const song = JZ.analyze(JZ.demoInput('fly'));
  const opts = { style: 'rnb', form: 'head', humanize: 0, swing: 0, seed: 12 };
  const band = JZ.arrange(song, { ...opts, mode: 'band' });
  const orch = JZ.arrange(song, { ...opts, mode: 'orchestra' });
  const original = JZ.arrange(song, { ...opts, mode: 'original' });
  const onsets = notes => notes.map(n => n.start);
  const expected = part => onsets(band.notes.filter(n => n.part === part));
  assert.deepEqual(orch.tracks.map(t => t.program), [40, 48, 42, 73, 60, 46]);
  assert.deepEqual(onsets(orch.notes.filter(n => n.track === 1)), expected('comp'));
  assert.deepEqual(onsets(orch.notes.filter(n => n.track === 2)), expected('bass'));
  assert.deepEqual(onsets(original.notes.filter(n => n.track === 1)),
    onsets(band.notes.filter(n => ['comp', 'bass'].includes(n.part))));
  const midi = require('node:fs').readFileSync(require.resolve('../samples/twinkle_piano_one_track.mid'));
  const single = JZ.analyze(JZ.importMidi(midi, 'Piano'));
  const a = JZ.arrange(single, { ...opts, mode: 'original' });
  assert.equal(a.tracks.length, 1);
  assert.ok(a.notes.every(n => n.track === 0 && n.part !== 'drums'));
  assert.ok(a.notes.some(n => n.part === 'bass' && n.start % 1 === 0.75));
});

test('supplementary instruments stay fixed across styles and a lone melody has no empty introduction', () => {
  const input = JZ.importMidi(blue, 'Solo');
  input.tracks = input.tracks.slice(0, 1);
  input.notes = input.notes.filter(n => !n.track);
  const s = JZ.analyze(input);
  for (const style of Object.keys(JZ.ENSEMBLE_STYLES)) {
    const solo = JZ.arrange(s, { mode: 'original', style });
    assert.equal(solo.tracks.length, 1);
    assert.equal(solo.headStart, 0);
    const band = JZ.arrange(s, { mode: 'band', style });
    assert.deepEqual(band.tracks.map(t => t.program), [56, 0, 32, 32]);
    assert.ok(band.tracks.every(t => t.count));
  }
});

test('instrumentation does not select the default style and a pad can carry the groove without a keyboard', () => {
  const input = JZ.importMidi(blue, 'Strings');
  input.tracks = input.tracks.slice(0, 2);
  input.tracks[1] = { ...input.tracks[1], name: 'Strings', program: 48 };
  input.notes = input.notes.filter(n => n.track < 2);
  for (const n of input.notes) if (n.track === 1) n.program = 48;
  const song = JZ.analyze(input, { melodyTrack: 0 });
  const demo = JZ.analyze(JZ.demoInput('fly'));
  for (const mode of Object.keys(JZ.MODES)) {
    assert.equal(JZ.arrange(song, { mode }).style, 'plain');
    assert.equal(JZ.arrange(demo, { mode }).style, 'swing');
  }
  const a = JZ.arrange(song, { mode: 'original', style: 'reggae', humanize: 0, swing: 0 });
  assert.deepEqual(a.tracks.map(identity), input.tracks.map(identity));
  const attacks = a.notes.filter(n => n.track === 1 && n.start >= a.headStart && n.start < a.headStart + 4);
  assert.deepEqual([...new Set(attacks.map(n => n.start - a.headStart))], [0.5, 1.5, 2.5, 3.5]);
});

test('a complete MIDI rhythm section changes instruments only, for every style and the entire piece', () => {
  const src = JZ.importMidi(blue, 'Blue Hour');
  const song = JZ.analyze(src);
  const player = new JZ.Player();
  const performance = a => a.notes.map(n => [n.track, n.pitch, n.start, n.dur, n.vel]);
  for (const style of Object.keys(JZ.ENSEMBLE_STYLES)) {
    const opts = { style, tempo: 87, swing: 0.37, form: 'solo', seed: 17 };
    const original = JZ.arrange(song, { ...opts, mode: 'original' });
    const band = JZ.arrange(song, { ...opts, mode: 'band' });
    assert.equal(band.style, style);
    assert.deepEqual(performance(band), performance(original));
    assert.deepEqual(band.controls, original.controls);
    assert.deepEqual(band.tracks.map(partIdentity), src.tracks.map(partIdentity));
    const expected = [56, 0, 32, 32];
    assert.deepEqual(band.tracks.map(t => t.program), expected);
    const notes = player._events(band);
    const file = JZ.importMidi(JZ.exportMidi(band), 'Jazz');
    assert.deepEqual(file.tracks.map(partIdentity), src.tracks.map(partIdentity));
    assert.ok(file.notes.every(n => n.program === expected[n.track] && !n.bank));
    assert.ok(notes.every(n => n.voice.program === expected[n.track] && !n.voice.midiBank));
    assert.deepEqual(programs(original, 0), [66, 59]);
  }
});

test('jazz and source instruments are independent while sound libraries follow the track', () => {
  const song = JZ.analyze(JZ.importMidi(blue, 'Blue Hour'));
  const voices = JZ.defaultVoices();
  voices.source[0] = { program: 73, set: 'fluid' };
  voices.ensemble.track1 = { program: 27, set: 'gs' };
  const check = (mode, expected) => {
    const a = JZ.arrange(song, { mode, style: 'rnb' });
    JZ.syncEnsemble(a, voices);
    const notes = new JZ.Player()._events(a);
    const file = JZ.importMidi(JZ.exportMidi(a), 'Export');
    for (const [i, program] of expected.entries()) {
      assert.ok(notes.filter(n => n.track === i).every(n => n.voice.program === program && n.voice.key === (i ? 'gs' : 'fluid')));
      assert.deepEqual(programs(file, i), [program]);
    }
  };
  check('original', [73, 27]);
  check('band', [56, 0]);
  voices.ensemble.track0 = { jazzProgram: 65 };
  voices.ensemble.track1.jazzProgram = 0;
  check('band', [65, 0]);
  check('orchestra', [73, 27]);
  check('original', [73, 27]);
  delete voices.source[0].program;
  const a = JZ.arrange(song, { mode: 'original' });
  JZ.syncEnsemble(a, voices);
  assert.deepEqual(programs(JZ.importMidi(JZ.exportMidi(a), 'Restored'), 0), [66, 59]);
});

test('one-track piano and shared-channel MIDI keep their parts in jazz playback and export', () => {
  for (const name of ['twinkle_piano_one_track', 'greensleeves']) {
    const bytes = require('node:fs').readFileSync(require.resolve('../samples/' + name + '.mid'));
    const src = JZ.importMidi(bytes, name);
    const a = JZ.arrange(JZ.analyze(src), { mode: 'band', style: 'rnb', humanize: 0 });
    const file = JZ.importMidi(JZ.exportMidi(a), 'Jazz');
    assert.deepEqual(file.tracks.slice(0, src.tracks.length).map(partIdentity), src.tracks.map(partIdentity));
    const expected = [src.tracks.length === 1 ? 26 : 66, 0, 32, 32];
    assert.deepEqual(file.tracks.map(t => t.program), expected);
    assert.ok(file.notes.every(n => n.program === expected[n.track]));
  }
});
