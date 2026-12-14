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
