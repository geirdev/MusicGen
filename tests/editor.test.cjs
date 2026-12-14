const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');

// Keep the entire theme in the reprise even when the tempo doubles.
const song = JZ.compose({ mood: 'jazzy', bars: 16, seed: 27 });
const pair = [{ root: 6, type: 'm9' }, { root: 5, type: 'dom7' }];
test('split and merged edits survive arrangement, scaling and rerolls', () => {
  const edited = JZ.editBar(JZ.editBar(song, 0, pair), 1, [pair[0]]);
  for (const factor of [0.5, 1, 2]) for (const run of [JZ.arrange, JZ.arrangePiano]) {
    const arr = run(JZ.rescale(edited, factor), { seed: 42, harmony: 'reharm', form: 'solo' });
    for (const start of [arr.headStart, arr.outStart]) {
      const first = arr.chords.filter(c => c.start >= start && c.start < start + 8 * factor);
      assert.deepEqual(first.map(c => c.symbol), ['F#m9', 'F7', 'F#m9']);
      assert.deepEqual(first.map(c => c.dur), [2 * factor, 2 * factor, 4 * factor]);
    }
  }
  assert.equal(song.overrides, undefined);
  assert.deepEqual(JZ.sourceBar(JZ.editBar(edited, 0, null), 0), JZ.sourceBar(song, 0));
});

test('overrides split a held chord without removing its tail', () => {
  const source = [{ start: 0, dur: 16, root: 0, type: 'maj7' }];
  const result = JZ.applyOverrides(JZ.editBar(song, 1, pair), source);
  assert.deepEqual(result.map(c => [c.start, c.dur]), [[0, 4], [4, 2], [6, 2], [8, 8]]);
});
