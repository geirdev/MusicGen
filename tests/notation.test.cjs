const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const abcjs = require('../vendor/abcjs-basic-min.js');
const { notationPage, startBeat, scoreBar } = JZ.notation;

function verifyPage(arr, first, simple) {
  const abc = notationPage(arr, first, 8, 4, simple);
  const tune = abcjs.parseOnly(abc)[0];
  assert.equal(tune.warnings, undefined);
  const expected = Math.min(8, Math.ceil(arr.score.total / arr.meter) - first);
  const counts = arr.piano ? [0, 0] : [0];
  for (const line of tune.lines) {
    assert.equal(line.staff.length, counts.length);
    line.staff.forEach((staff, i) => {
      let length = 0;
      for (const element of staff.voices[0]) {
        if (element.el_type === 'note') length += element.duration;
        if (element.el_type === 'bar') {
          assert.equal(length, arr.meter / 4);
          counts[i]++;
          length = 0;
        }
      }
    });
  }
  assert.ok(counts.every(n => n === expected));
}

test('each sheet page has complete measures in every style and both meters', () => {
  for (const id of ['fly', 'river']) {
    const song = JZ.analyze(JZ.demoInput(id));
    const pieces = [
      ...Object.keys(JZ.STYLES).map(style => JZ.arrange(song, { style })),
      ...Object.keys(JZ.PIANO_GENRES).map(genre => JZ.arrangePiano(song, { genre })),
    ];
    for (const arr of pieces) {
      for (let i = 0; i < arr.score.total / arr.meter; i += 8) {
        verifyPage(arr, i, false);
        if (arr.piano) verifyPage(arr, i, true);
      }
    }
  }
});

test('display options leave the played notes and MusicXML unchanged', () => {
  const arr = JZ.arrangePiano(JZ.analyze(JZ.demoInput('fly')), { pedal: true });
  const xml = JZ.exportMusicXML(arr);
  const before = structuredClone(arr.notes);
  assert.notEqual(notationPage(arr, 0, 8, 4), notationPage(arr, 0, 8, 4, true));
  assert.equal(JZ.exportMusicXML(arr), xml);
  assert.deepEqual(arr.notes, before);
});

test('score navigation follows the piano slowdown and preserves 6/9 labels', () => {
  const song = JZ.editBar(JZ.analyze(JZ.demoInput('fly')), 0, [{ root: 0, type: '69' }]);
  const arr = JZ.arrangePiano(song);
  assert.match(notationPage(arr, 0, 8, 4), /6∕9/);
  const last = Math.ceil(arr.score.total / arr.meter) - 1;
  assert.ok(startBeat(arr, last) > last * arr.meter);
  for (let i = 1; i <= last; i++) {
    assert.equal(scoreBar(arr, startBeat(arr, i) - 0.001), i - 1);
    assert.equal(scoreBar(arr, startBeat(arr, i)), i);
  }
  assert.equal(scoreBar(arr, arr.total), last);
});
