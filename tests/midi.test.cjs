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
