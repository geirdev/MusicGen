const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');

const input = (pitches) => ({
  name: 'Solo', bpm: 60, tracks: [{ name: 'Lead' }],
  notes: pitches.map((pitch, start) => ({ pitch, track: 0, vel: 0.8, start, dur: 0.9 })),
});

test('a descending monophonic line survives a register change', () => {
  const pitches = [72, 74, 76, 77, 60, 59, 57, 55, 53, 52, 50, 48, 50, 52, 53, 55];
  for (const melodyTrack of [undefined, 0]) {
    const song = JZ.analyze(input(pitches), { melodyTrack });
    assert.deepEqual(song.melody.map(n => n.pitch), pitches);
    assert.equal(song.trackRanking[0].count, pitches.length);
  }
});

test('a single piano track still drops simultaneous accompaniment notes', () => {
  const { Midi } = require('../vendor/Midi.js');
  const file = require('node:fs').readFileSync(require.resolve('../samples/twinkle_piano_one_track.mid'));
  const demo = JZ.fromMidi(new Midi(file), 'Piano');
  assert.equal(JZ.analyze(demo).melody.length, 42);
});

test('timeline includes a sustained final note', () => {
  const source = input([60, 62, 64, 67, 60]);
  source.notes.at(-1).dur = 12;
  const arr = JZ.arrange(JZ.analyze(source), { style: 'ballad', form: 'head', tempo: 60, impro: 0 });
  assert.ok(arr.total >= 24);
  assert.ok(arr.notes.every(n => n.start + n.dur <= arr.total));
  assert.equal(arr.chords.at(-1).start + arr.chords.at(-1).dur, arr.total);
});

test('the longest tempo includes the duration of the last note, in seconds', () => {
  const header = { ppq: 480, tempos: [{ ticks: 0, bpm: 120 }, { ticks: 1920, bpm: 72 }], timeSignatures: [] };
  const tr = { notes: [{ ticks: 0, durationTicks: 1920 }, { ticks: 1920, durationTicks: 1440 }] };
  assert.equal(JZ.fromMidi({ header, tracks: [tr] }, 'tempo').bpm, 72);
});

test('odd length half-time sections have no chord gaps', () => {
  const song = JZ.rescale(JZ.analyze(JZ.demoInput('leaves')), 0.5);
  assert.equal(song.bars, 17);
  const a = JZ.arrange(song, { style: 'rnb', form: 'solo' });
  a.chords.slice(1).forEach((c, i) => assert.equal(c.start, a.chords[i].start + a.chords[i].dur));
});

test('seeking starts near-boundary hits at zero and restores held notes only', () => {
  const events = [];
  const old = global.Tone;
  global.Tone = { Transport: { start() {}, stop() {}, cancel() {}, schedule(f, at) { events.push([f, at]); } } };
  try {
    const player = new JZ.Player();
    const played = [];
    player.g = {
      applyFx() {}, insts: {}, crackle: {},
      trigger(n, time, dur) { played.push([n.pitch, time, dur]); },
    };
    player.play({ bpm: 60, total: 12, notes: [
      { part: 'melody', pitch: 72, start: 6, dur: 3 },
      { part: 'drums', pitch: 42, start: 7.9, dur: 0.25 },
      { part: 'bass', pitch: 40, start: 7.986, dur: 1 },
      { part: 'drums', pitch: 49, start: 7.998, dur: 1 },
    ] }, 8);
    for (const [f, at] of events.slice(0, -1)) { assert.ok(at >= 0); f(at); }
    assert.deepEqual(played, [[72, 0, 1], [40, 0, 1], [49, 0, 1]]);
  } finally { global.Tone = old; }
});

test('viewport index includes held and visible notes while skipping hidden ones', () => {
  const events = [
    { start: 0, dur: 6 }, { start: 1, dur: 1 },
    { start: 4, dur: 1 }, { start: 10, dur: 1 },
  ];
  const visible = JZ.indexEvents(events);
  assert.deepEqual(visible(3, 5), [events[0], events[2]]);
  assert.deepEqual(visible(7, 8), []);
  assert.deepEqual(visible(9, 12), [events[3]]);
});
