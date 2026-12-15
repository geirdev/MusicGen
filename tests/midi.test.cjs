const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const combo = require('./midi-fixture.cjs');

test('original MIDI keeps programs, drums, timing and controls separate from analysis', () => {
  const input = JZ.importMidi(combo(), 'Combo');
  assert.deepEqual(input.tracks.map(t => [t.channel, t.program, t.changes]), [[2, 65, true], [4, 33, false], [9, 32, false]]);
  assert.ok(input.tracks[2].isDrum);
  const song = JZ.analyze(input);
  assert.equal(song.melodyTracks[0], 0);
  assert.ok(!song.original.some(n => n.track === 2));
  const src = JZ.midiPerformance(input);
  assert.equal(src.notes.length, 48);
  const lead = src.notes.filter(n => n.track === 0);
  assert.equal(lead[7].program, 65);
  assert.equal(lead[7].dur, 0.5);
  assert.equal(lead[8].program, 40);
  assert.equal(lead[8].start, 4);
  assert.equal(lead[8].dur, 0.75);
  assert.equal(src.notes[2].dur, 1 / 24);
  assert.equal(src.total, 10);
  assert.equal(src.controls[0].value, 16);
});

test('a virtual instrument leaves the MIDI intact and a patch override changes only its own part', () => {
  const bytes = combo(), input = JZ.importMidi(bytes, 'Combo');
  assert.equal(JZ.exportSourceMidi(bytes, input.tracks, { 0: { set: 'studio' } }), bytes);
  const file = JZ.exportSourceMidi(bytes, input.tracks, { 0: { program: 0 }, 2: { program: 40 } });
  const next = JZ.importMidi(file, 'Combo');
  assert.deepEqual(next.tracks.map(t => t.program), [0, 33, 40]);
  assert.deepEqual(next.notes, input.notes.map(n => ({ ...n, program: [0, 33, 40][n.track] })));
  assert.deepEqual(next.controls, input.controls);
  assert.deepEqual(next.tempos, input.tempos);
});

test('all 128 programs map independently of the selected instrument library', () => {
  assert.equal(new Set(JZ.GM_FILES).size, 128);
  assert.equal(JZ.GM_NAMES.length, 128);
  const tracks = [{ channel: 4, program: 65 }];
  const notes = Array.from({ length: 128 }, (_, program) => ({ track: 0, part: 'original', pitch: 63, program }));
  const src = { notes, tracks, setKey: 'gs' };
  const gs = new JZ.Player()._events(src);
  for (let i = 0; i < notes.length; i++) {
    assert.equal(gs[i].voice.program, i);
    assert.equal(gs[i].voice.bank, 'gs');
    assert.equal(gs[i].voice.channel, 4);
  }
  const cloud = JZ.assignVoices({ ...src, voices: { 0: { set: 'fluid' } } }, notes, 'studio');
  assert.deepEqual(cloud.map(n => n.voice.bank), JZ.GM_FILES.map(k => 'FluidR3_GM/' + k));
  const piano = new JZ.Player()._events({ ...src, voices: { 0: { set: 'studio', program: 0 } } });
  assert.ok(piano.every(n => n.sample?.voice === 'c5'));
  assert.equal(notes[65].program, 65);
});

test('arranged parts and piano hands export selected programs, regardless of library', () => {
  const { Midi } = require('../vendor/Midi.js');
  globalThis.Midi = Midi;
  const song = JZ.analyze(JZ.demoInput('fly'));
  const voices = { melody: { program: 56, set: 'gs' }, comp: { program: 40 }, drums: { program: 32 } };
  const band = { ...JZ.arrange(song), voices };
  const input = new Midi(JZ.exportMidi(band));
  assert.deepEqual(input.tracks.map(t => t.instrument.number), [56, 40, 32, 32]);
  assert.equal(input.tracks[3].channel, 9);
  const defaults = JZ.arrange(song);
  assert.equal(defaults.sound.lead, 'tenor');
  const notes = new JZ.Player()._events(defaults);
  assert.ok(notes.filter(n => n.part === 'melody').every(n => n.voice.bank === 'gs' && n.voice.program === 66));
  assert.ok(notes.filter(n => n.part === 'comp').every(n => n.sample?.voice === 'c5'));
  const piano = { ...JZ.arrangePiano(song, { pedal: true }), voices };
  const dual = new Midi(JZ.exportMidi(piano));
  assert.deepEqual(dual.tracks.map(t => [t.channel, t.instrument.number]), [[0, 56], [1, 40]]);
  assert.ok(dual.tracks.every(t => t.controlChanges[64]?.length));
});

test('sampled piano follows channel sustain until the next attack or pedal up, without changing MIDI', () => {
  const a = {
    tracks: [{ channel: 3, program: 0 }], setKey: 'studio', total: 4,
    notes: [0, 1, 3].map(start => ({ part: 'original', start, dur: 0.5, pitch: 60, vel: 0.7, track: 0 })),
    controls: [{ channel: 3, cc: 64, value: 127, time: 0.1 }, { channel: 3, cc: 64, value: 0, time: 2.75 }],
  };
  const p = new JZ.Player();
  assert.deepEqual(p._readyEvents(a).map(n => n.dur), [1, 1.75, 0.5]);
  assert.deepEqual(p._readyEvents({ ...a, setKey: 'gs' }).map(n => n.dur), [0.5, 0.5, 0.5]);
  assert.deepEqual(a.notes.map(n => n.dur), [0.5, 0.5, 0.5]);
});
