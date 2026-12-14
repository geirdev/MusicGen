const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const { Midi } = require('../vendor/Midi.js');
global.Midi = Midi;
const song = JZ.analyze(JZ.demoInput('twinkle'));

test('the score limits simultaneous keys and span per hand at practice levels', () => {
  for (const genre of Object.keys(JZ.PIANO_GENRES)) {
    for (const difficulty of ['beginner', 'intermediate']) {
      const { score } = JZ.arrangePiano(song, { genre, difficulty, handSpan: 9 });
      for (const part of ['melody', 'comp']) {
        let active = [];
        for (const n of score.notes.filter(n => n.part === part).sort((a, b) => a.start - b.start)) {
          active = active.filter(p => p.start + p.dur > n.start + 1e-6);
          assert.ok(active.every(p => Math.abs(n.pitch - p.pitch) <= 9));
          active.push(n);
          assert.ok(active.length <= (difficulty === 'beginner' ? 1 : 3));
        }
      }
    }
  }
});

test('pedal is opt-in and MIDI carries CC64 even with only the left hand', () => {
  const a = JZ.arrangePiano(song, { pedal: true });
  const before = structuredClone(a.notes);
  const performed = JZ.performedNotes(a);
  assert.ok(performed.some((n, i) => n.dur > a.notes[i].dur));
  assert.deepEqual(a.notes, before);
  const m = new Midi(JZ.exportMidi(a, { melody: true }));
  const controls = m.tracks[0].controlChanges[64];
  assert.equal(controls.length, a.pedal.length);
  assert.equal(controls.at(-1).value, 0);
  assert.equal(JZ.arrangePiano(song).pedal.length, 0);
});

test('MusicXML preserves both staff timelines, rests, and XML-safe titles', () => {
  for (const { id } of JZ.DEMOS) {
    const a = JZ.arrangePiano(JZ.analyze(JZ.demoInput(id)), { pedal: true });
    a.name = '봄 & 여름 <왈츠>';
    const xml = JZ.exportMusicXML(a, { comp: true });
    assert.match(xml, /봄 &amp; 여름 &lt;왈츠&gt;/);
    assert.match(xml, /<staves>2<\/staves>/);
    assert.match(xml, /<pedal type="start"/);
    for (const [, measure] of xml.matchAll(/<measure [^>]*>(.*?)<\/measure>/gs)) {
      const hands = measure.split(/<backup>.*?<\/backup>/);
      assert.equal(hands.length, 2);
      assert.doesNotMatch(hands[1], /<pitch>/);
      for (const notes of hands) {
        let length = 0;
        for (const [, note] of notes.matchAll(/<note>(.*?)<\/note>/gs)) {
          if (!note.includes('<chord/>')) length += Number(note.match(/<duration>(\d+)/)[1]);
        }
        assert.equal(length, a.meter * 4);
      }
    }
  }
});
