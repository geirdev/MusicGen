const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');

test('full preservation disables theme ornaments and restores source attack deviations', () => {
  const demo = JZ.demoInput('twinkle');
  for (const n of demo.notes) if (n.track === 0) n.start += 0.04;
  const song = JZ.analyze(demo);
  const a = JZ.arrange(song, { preserve: 1, rhythm: 1, impro: 1, swing: 1, form: 'head' });
  const notes = a.notes.filter(n => n.part === 'melody');
  assert.deepEqual(notes.map(n => n.pitch), song.melody.map(n => n.pitch));
  assert.ok(Math.abs(notes[1].start - a.headStart - 1.04) < 1e-5);
});

test('sparse accompaniment keeps complete chords and does not alter the melody', () => {
  const song = JZ.analyze(JZ.demoInput('ode'));
  for (const run of [JZ.arrange, JZ.arrangePiano]) {
    const dense = run(song, { density: 1, humanize: 0 });
    const sparse = run(song, { density: 0, humanize: 0 });
    assert.ok(sparse.notes.length < dense.notes.length);
    assert.deepEqual(sparse.notes.filter(n => n.part === 'melody'), dense.notes.filter(n => n.part === 'melody'));
    assert.ok(sparse.notes.some(n => n.part === 'comp'));
  }
});

test('audio grid uses the input timebase for BPM, phase and meter correction', () => {
  const input = { bpm: 120, period: 0.5, origin: 0.05, notes: [{ start: 1, dur: 2 }] };
  const result = JZ.retimeAudio(input, { bpm: 90, offset: 50, meter: 3 });
  assert.equal(result.notes[0].start, 0.75);
  assert.equal(result.notes[0].dur, 1.5);
  assert.equal(result.timeSigs[0].num, 3);
  assert.equal(input.notes[0].start, 1);
  assert.throws(() => JZ.retimeAudio(input, { bpm: 0, offset: -100, meter: 4 }));
});
