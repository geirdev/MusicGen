const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const combo = require('./midi-fixture.cjs');
const blue = require('node:fs').readFileSync(require.resolve('../samples/Blue Hour.mid'));

function layeredSong() {
  const file = MidiFile.parseMidi(combo());
  file.header.format = 1;
  for (const [channel, program, pitch, name] of [[6, 48, 56, 'Strings'], [7, 26, 53, 'Guitar'],
    [13, 4, 48, 'Keys'], [0, 73, 110, 'Flute'], [9, 32, 49, 'Crash']]) {
    file.tracks.push([
      { type: 'trackName', text: name, deltaTime: 0 },
      { type: 'controller', controllerType: 0, value: channel === 6 ? 8 : 0, channel, deltaTime: 0 },
      { type: 'programChange', channel, programNumber: program, deltaTime: 0 },
      { type: 'noteOn', channel, noteNumber: pitch, velocity: 65, deltaTime: 0 },
      { type: 'noteOff', channel, noteNumber: pitch, velocity: 0, deltaTime: 480 },
      { type: 'endOfTrack', deltaTime: 0 },
    ]);
  }
  return JZ.importMidi(Uint8Array.from(MidiFile.writeMidi(file)), 'Layers');
}
const identity = t => [t.name, t.channel, t.program, !!t.isDrum];
const programs = (arr, track) => [...new Set(arr.notes.filter(n => n.track === track).map(n => n.program))];

test('every non-piano arrangement retains the full source ensemble and changing patches', () => {
  const input = layeredSong();
  const song = JZ.analyze(input);
  const saved = structuredClone(song);
  for (const mode of ['original', 'band', 'orchestra']) {
    for (const style of Object.keys(JZ.STYLES)) {
      const a = JZ.arrange(song, { mode, style, form: 'solo', density: 0, seed: 281 });
      assert.deepEqual(a.tracks.slice(0, input.tracks.length).map(identity), input.tracks.map(identity));
      if (mode === 'original') assert.equal(a.tracks.length, input.tracks.length);
      for (const [i, tr] of a.tracks.entries()) {
        assert.ok(tr.count, mode + ' lost track ' + i);
        if (i < input.tracks.length) assert.deepEqual(programs(a, i), i ? [tr.program] : [65, 40]);
      }
      assert.ok(a.notes.filter(n => n.track === 3).every(n => n.bank === 1024));
      assert.ok(a.notes.every(n => n.start >= 0 && n.dur > 0 && n.start + n.dur <= a.total));
      assert.ok(a.notes.some(n => n.track === 7 && n.pitch === 49 && n.part === 'drums'));
    }
  }
  assert.deepEqual(song, saved);
  const solo = JZ.arrangePiano(song);
  assert.deepEqual(new Set(solo.notes.map(n => n.part)), new Set(['melody', 'comp']));
  assert.equal(solo.tracks, undefined);
});

test('changing form, editing sections and clock scaling carry melody patches and percussion together', () => {
  const song = JZ.analyze(JZ.importMidi(blue, 'Blue Hour'));
  const repeated = JZ.orderSections(song, [0, 0]);
  assert.equal(repeated.backing.length, 2 * song.backing.length);
  for (const factor of [0.5, 1, 2]) {
    const a = JZ.arrange(JZ.rescale(repeated, factor), { form: 'head', humanize: 0, swing: 0, preserve: 1 });
    assert.equal(a.ensemble, 'original');
    assert.equal(a.headStart, 0);
    const lead = a.notes.filter(n => n.track === 0);
    assert.deepEqual(lead.map(n => n.program), repeated.melody.map(n => n.program));
    assert.deepEqual(a.notes.filter(n => n.part === 'drums').map(n => n.start),
      repeated.backing.map(n => n.start * factor));
  }
});

test('original solo stays solo and orchestral sections have individual, playable lines', () => {
  const single = require('node:fs').readFileSync(require.resolve('../samples/twinkle_piano_one_track.mid'));
  const song = JZ.analyze(JZ.importMidi(single, 'Solo'));
  assert.equal(JZ.arrange(song).tracks.length, 1);
  const a = JZ.arrange(JZ.analyze(JZ.demoInput('river')), { mode: 'orchestra' });
  assert.deepEqual(a.tracks.map(t => t.program), [40, 48, 42, 73, 60, 46]);
  assert.ok(a.tracks.every(t => t.count > 0));
  assert.ok(!a.notes.some(n => n.part === 'drums'));
  assert.equal(new Set(a.tracks.map(t => t.channel)).size, a.tracks.length);
});
