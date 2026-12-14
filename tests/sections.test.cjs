const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const base = JZ.compose({ seed: 79, mood: 'bright', bars: 32 });
const song = JZ.editBar(base, 3, [{ root: 0, type: 'maj7' }]);

test('rewrite retains outside notes, harmony and locked bars', () => {
  const fresh = JZ.recomposeRange(song, 0, 8, 'sad', 49);
  assert.notDeepEqual(song.melody, fresh.melody);
  const after = s => s.melody.filter(n => n.start >= 32);
  assert.deepEqual(after(song), after(fresh));
  assert.deepEqual(fresh.chords, song.chords);
  assert.deepEqual(fresh.overrides, song.overrides);
  assert.deepEqual(fresh.melody, JZ.recomposeRange(song, 0, 8, 'sad', 49).melody);
});

test('transposition moves only selected notes and chords, full transposition also moves key', () => {
  const shifted = JZ.transposeRange(song, 0, 8, 2);
  assert.equal(shifted.melody[0].pitch, song.melody[0].pitch + 2);
  assert.equal(shifted.overrides[3][0].root, 2);
  assert.equal(shifted.melody.at(-1).pitch, song.melody.at(-1).pitch);
  assert.equal(shifted.key.tonic, song.key.tonic);
  assert.equal(JZ.transposeRange(song, 0, 32, -1).key.tonic, JZ.mod12(song.key.tonic - 1));
});

test('section reordering and duplication carry pins and a continuous chord timeline', () => {
  const result = JZ.orderSections(song, [2, 0, 0]);
  assert.equal(result.bars, 24);
  assert.deepEqual(Object.keys(result.overrides), ['11', '19']);
  assert.deepEqual(result.composed.sections.map(s => s.start), [0, 32, 64]);
  assert.equal(JZ.endOf(result.chords), result.bars * result.meter);
  assert.ok(JZ.arrangePiano(result).notes.length);
});

test('each mood extends a 3/4 imported melody by exactly eight bars', () => {
  for (const mood of Object.keys(JZ.COMPOSE_MOODS)) {
    const source = JZ.analyze(JZ.demoInput('river'));
    const result = JZ.extendSong(source, mood, 671);
    assert.equal(source.meter, 3);
    assert.equal(result.bars, source.bars + 8);
    assert.equal(JZ.endOf(result.melody), result.bars * 3);
    assert.equal(JZ.endOf(result.chords), result.bars * 3);
    assert.equal(result.melody[0].pitch, source.melody[0].pitch);
    assert.ok(JZ.arrange(result).notes.length);
  }
});
