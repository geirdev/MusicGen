const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const { Midi } = require('../vendor/Midi.js');
global.Midi = Midi;

function checkAll(song, options) {
  for (const [defs, run, field] of [[JZ.STYLES, JZ.arrange, 'style'], [JZ.PIANO_GENRES, JZ.arrangePiano, 'genre']]) {
    for (const [key, d] of Object.entries(defs)) {
      const fit = JZ.fitTempo(song.bpm, d);
      const scaled = JZ.rescale(song, fit.factor);
      const opts = { [field]: key, tempo: fit.tempo, swing: d.swing, form: d.form, harmony: d.harmony, impro: 0.55, seed: 1, ...options };
      const arr = run(scaled, opts);
      assert.deepEqual(run(scaled, opts).notes, arr.notes);
      assert.ok(arr.notes.length && arr.total >= JZ.endOf(arr.notes), song.name + ' ' + key);
      for (const n of arr.notes) {
        assert.ok(Number.isInteger(n.pitch) && n.pitch >= 0 && n.pitch <= 127);
        assert.ok(n.start >= 0 && n.dur > 0 && n.vel > 0 && n.vel <= 1);
      }
      let end = 0;
      for (const c of arr.chords) {
        assert.ok(c.dur > 0 && Math.abs(c.start - end) < 1e-5, song.name + ' ' + key);
        end = c.start + c.dur;
      }
      assert.ok(Math.abs(end - arr.total) < 1e-5);
    }
  }
}

test('the standards keep their lead lines, keys and complete chord changes', () => {
  const charts = [
    ['fly', 32, 4, 0, 'major'], ['leaves', 33, 4, 7, 'minor'],
    ['river', 34, 3, 0, 'major'], ['love', 36, 4, 0, 'major'],
  ];
  assert.deepEqual(JZ.DEMOS.map(d => d.id), charts.map(c => c[0]));
  for (const [id, bars, meter, tonic, mode] of charts) {
    const input = JZ.demoInput(id);
    const song = JZ.analyze(input);
    assert.deepEqual([song.bars, song.meter, song.key], [bars, meter, { tonic, mode }]);
    assert.deepEqual(song.melody.map(n => n.pitch), input.notes.filter(n => !n.track).map(n => n.pitch));
    assert.deepEqual(song.chords, JZ.demoChart(id, bars, meter).chords);
    assert.equal(JZ.endOf(song.chords), bars * meter);
    assert.ok(song.chords.every(c => JZ.BASE[c.q]));
  }
});

test('all demos, harmonies, forms and styles have reproducible, complete timelines', () => {
  for (const { id } of JZ.DEMOS) {
    const song = JZ.analyze(JZ.demoInput(id));
    for (const harmony of ['basic', 'tension', 'reharm']) {
      for (const form of ['head', 'solo']) checkAll(song, { harmony, form });
    }
  }
});

test('all moods, meters, modes and lengths work in every arranger', () => {
  for (const mood of Object.keys(JZ.COMPOSE_MOODS)) {
    for (const meter of [3, 4]) for (const mode of ['major', 'minor']) for (const bars of [16, 32]) {
      checkAll(JZ.compose({ mood, meter, mode, bars, seed: 1 }));
    }
  }
});

test('MIDI title is UTF-8 for both source and arrangement exports', () => {
  const s = JZ.compose({ seed: 1 });
  s.name = '저녁 산책';
  for (const bytes of [JZ.exportSongMidi(s), JZ.exportMidi(JZ.arrange(s))]) {
    const encoded = new Midi(bytes).header.name;
    assert.equal(Buffer.from(encoded, 'latin1').toString('utf8'), s.name);
  }
});

test('160k input notes do not overflow the call stack', () => {
  const notes = Array.from({ length: 160000 }, (_, i) =>
    ({ pitch: 36 + i % 48, start: Math.floor(i / 48) / 16, dur: 0.125, track: i % 48, vel: 0.77 }));
  assert.equal(JZ.analyze({ notes, bpm: 120 }).original.length, notes.length);
});
