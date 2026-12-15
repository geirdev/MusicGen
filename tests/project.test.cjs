const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');

function snapshot() {
  return {
    source: 'composed', song: JZ.compose({ seed: 1 }), composeOpts: { mood: 'bright' },
    seed: 3, mode: 'piano', setKey: 'studio', track: 'auto', mix: JZ.defaultMix(),
    loop: { from: 1, to: 4 }, eq: { bands: JZ.EQ_DEFAULT_BANDS },
    opts: { ...JZ.ARRANGE_DEFAULTS, genre: 'popballad', tempo: 100 },
  };
}
test('project round trip preserves composition, edits, mixer and seed', async () => {
  const a = snapshot();
  a.song = JZ.editBar(a.song, 2, [{ root: 5, type: 'm9' }]);
  a.mix.comp.db = -10;
  const b = await JZ.readProject(JZ.packProject(a));
  assert.deepEqual(b.song, a.song);
  assert.deepEqual(b.mix, a.mix);
  assert.equal(b.seed, 3);
});

test('project refuses invalid header, styles, chords and filter settings', async () => {
  await assert.rejects(JZ.readProject(new Blob(['bad'])));
  for (const corrupt of [s => { s.opts.style = 'invalid'; }, s => { s.song.chords[0].root = -1; },
    s => { s.eq.bands[0].freq = -10; }]) {
    const a = structuredClone(snapshot());
    corrupt(a);
    await assert.rejects(JZ.readProject(JZ.packProject(a)));
  }
});

test('project rejects invalid practice settings, timing and edited accompaniment', async () => {
  for (const corrupt of [
    s => { s.opts.density = 2; },
    s => { s.opts.handSpan = 13; },
    s => { s.opts.difficulty = 'unknown'; },
    s => { s.opts.pedal = 'false'; },
    s => { s.song.melody[0].timingOffset = 8; },
    s => { s.song.accomp[0].dur = -1; },
    s => { s.song.trackRanking = {}; },
  ]) {
    const a = snapshot();
    corrupt(a);
    await assert.rejects(JZ.readProject(JZ.packProject(a)), /프로젝트/);
  }
});

test('instrument maps are optional and reject invalid programs, providers and track IDs', async () => {
  const old = await JZ.readProject(JZ.packProject(snapshot()));
  assert.deepEqual(old.voices, JZ.defaultVoices());
  for (const invalid of [
    { band: { melody: { program: 128 } } }, { piano: { comp: { set: 'bad' } } },
    { source: { 0: { program: 1 } } }, { sourceSet: 'constructor' },
    { piano: { drums: { set: 'gs' } } },
  ]) {
    const data = { ...snapshot(), voices: { ...JZ.defaultVoices(), ...invalid } };
    await assert.rejects(JZ.readProject(JZ.packProject(data)), /프로젝트/);
  }
});

test('preserved MIDI parts and edited percussion survive a project reload', async () => {
  const bytes = require('./midi-fixture.cjs')();
  const input = JZ.importMidi(bytes, 'Combo');
  const state = {
    ...snapshot(), source: 'midi', input: { name: input.name }, mode: 'orchestra',
    song: JZ.orderSections(JZ.analyze(input), [0, 0]), voices: JZ.defaultVoices(),
  };
  state.opts.orchestraStyle = 'plain';
  state.mix.ch4 = { ...state.mix.bass, db: -4 };
  state.voices.ensemble.track1 = { program: 34, jazzProgram: 43, set: 'gs' };
  state.voices.ensemble.flute = { program: 72 };
  const restored = await JZ.readProject(JZ.packProject(state, bytes));
  assert.deepEqual(restored.song.backing, state.song.backing);
  assert.deepEqual(restored.voices, state.voices);
  assert.deepEqual(restored.mix, state.mix);
  for (const corrupt of [
    s => { s.mix.ch16 = s.mix.ch4; },
    s => { s.voices.ensemble.track999 = { program: 3 }; },
    s => { s.voices.ensemble.track1.jazzProgram = 128; },
    s => { s.voices.ensemble.flute.jazzProgram = 24; },
    s => { s.voices.ensembleSet = 'bad'; },
    s => { s.song.backing[0].track = 10; },
    s => { s.song.melody[0].program = 200; },
    s => { s.opts.orchestraStyle = 'unknown'; },
  ]) {
    const s = structuredClone(state);
    corrupt(s);
    await assert.rejects(JZ.readProject(JZ.packProject(s, bytes)), /프로젝트/);
  }
});

test('older four-part MIDI assignments move to the matching source tracks', async () => {
  const bytes = require('./midi-fixture.cjs')();
  const data = { ...snapshot(), source: 'midi', mode: 'band', input: { name: 'Combo' },
    voices: { sourceSet: 'gs', source: {}, band: { melody: { program: 57 }, bass: { set: 'studio' } }, piano: {} } };
  data.mix.bass.db = -6;
  const restored = await JZ.readProject(JZ.packProject(data, bytes));
  assert.deepEqual(restored.voices.ensemble, { track0: { program: 57 }, track1: { set: 'studio' } });
  assert.equal(restored.mix.ch4.db, -6);
  const a = JZ.arrange(restored.song);
  JZ.syncEnsemble(a, restored.voices);
  assert.ok(new JZ.Player()._events(a).filter(n => !n.track).every(n => n.voice.program === 57));

  const oldInput = JZ.importMidi(bytes, 'Combo');
  delete oldInput.source;
  delete oldInput.tempos;
  for (const t of oldInput.tracks) delete t.channel;
  for (const n of oldInput.notes) delete n.program;
  const old = await JZ.readProject(JZ.packProject({ ...data, input: oldInput }));
  assert.deepEqual(JZ.arrange(old.song).tracks.map(t => t.program), [65, 33, 32]);
});

test('old projects use the audible style only, with piano technique and instrument choices kept separately', async () => {
  for (const [mode, genre, style, pianoTechnique] of [
    ['original', 'popballad', 'funk', 'auto'],
    ['band', 'classical', 'rnb', 'auto'],
    ['orchestra', 'stride', 'bossa', 'auto'],
    ['piano', 'rnb', 'rnb', 'auto'],
    ['piano', 'classical', 'plain', 'classical'],
  ]) {
    const old = snapshot();
    old.mode = mode;
    old.voices = JZ.defaultVoices();
    old.voices.band.comp = { program: 27, set: 'fluid' };
    Object.assign(old.opts, { genre, style: 'rnb', originalStyle: 'funk', orchestraStyle: 'bossa' });
    const data = await JZ.readProject(JZ.packProject(old));
    assert.equal(data.opts.style, style);
    assert.equal(data.opts.pianoTechnique, pianoTechnique);
    for (const key of ['genre', 'originalStyle', 'orchestraStyle']) assert.ok(!(key in data.opts));
    assert.deepEqual(data.voices.band.comp, old.voices.band.comp);
    if (mode === 'band') {
      assert.equal(data.voices.band.melody.program, 4);
      assert.equal(data.voices.band.bass.program, 33);
    }
    // A subsequent save in a different ensemble must not migrate again.
    data.mode = mode === 'original' ? 'piano' : 'original';
    const again = await JZ.readProject(JZ.packProject(data));
    assert.deepEqual(again.opts, data.opts);
    assert.deepEqual(again.voices, data.voices);
  }
});

test('the shared style, tempo and piano settings round trip in every instrumentation', async () => {
  const state = snapshot();
  delete state.opts.genre;
  Object.assign(state.opts, { pianoTechnique: 'newage', tempo: 83, swing: 0.37, form: 'head' });
  for (const mode of Object.keys(JZ.MODES)) {
    state.mode = mode;
    for (const style of ['plain', 'rnb']) {
      state.opts.style = style;
      const data = await JZ.readProject(JZ.packProject(state));
      assert.deepEqual(data.opts, state.opts);
      assert.equal(data.mode, mode);
    }
  }
  state.opts.pianoTechnique = 'constructor';
  await assert.rejects(JZ.readProject(JZ.packProject(state)), /프로젝트/);
});

test('old band projects keep inherited MIDI instruments, including the patches added for missing parts', async () => {
  const state = { ...snapshot(), mode: 'band', source: 'midi', input: { name: 'Combo' }, voices: JZ.defaultVoices() };
  delete state.song;
  state.opts.style = 'rnb';
  state.voices.source[0] = { program: 56 };
  const restored = await JZ.readProject(JZ.packProject(state, require('./midi-fixture.cjs')()));
  assert.deepEqual(restored.voices.source, state.voices.source);
  assert.deepEqual(restored.voices.ensemble, { comp: { program: 4 } });
  assert.equal(restored.opts.style, 'rnb');
});
