const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const JZ = require('./engine.cjs');

const trio = { lead: 'piano', comp: 'piano', bass: 'upright' };
const perform = notes => JZ.studio.score(notes, trio, false).map(n => n.sample);

test('the grand changes recordings with touch and uses the nearest recorded key', () => {
  const notes = [0.22, 0.4, 0.5, 0.63, 0.75, 0.93].map(vel => ({ part: 'melody', pitch: 61, vel }));
  const touches = perform(notes);
  assert.deepEqual(touches.map(t => t.key), [3, 6, 8, 10, 12, 15].map(v => 'studio/c5/60-' + v));
  assert.ok(touches.every(t => t.rate === 2 ** (1 / 12) && t.tail === 'studio/release/60'));
  assert.ok(notes.every(n => !n.sample));
  assert.equal(perform([{ part: 'original', pitch: 96, vel: 0.75 }])[0].tail, null);
});

test('repeated plucks and drum hits rotate takes in a reproducible order', () => {
  const repeated = n => perform(Array(4).fill(n)).map(s => s.key);
  const bass = repeated({ part: 'bass', pitch: 36, vel: 0.7 });
  assert.notEqual(bass[0], bass[1]);
  assert.equal(bass[0], bass[2]);
  const ride = { part: 'drums', drum: 'ride', pitch: 51, vel: 0.5 };
  const rides = repeated(ride);
  assert.equal(new Set(rides).size, 3);
  assert.equal(rides[0], rides[3]);
  assert.deepEqual(repeated(ride), rides);
});

test('all recorded keys, releases and drum layers exist locally and load only on demand', () => {
  const notes = [];
  for (const pitch of Array.from({ length: 88 }, (_, i) => 21 + i)) {
    for (const vel of [0.1, 0.4, 0.5, 0.65, 0.75, 1]) notes.push({ part: 'melody', pitch, vel });
    for (const vel of [0.6, 0.9]) for (let i = 0; i < 2; i++) notes.push({ part: 'bass', pitch, vel });
  }
  for (const drum of ['ride', 'snare', 'kick', 'hat', 'ohat', 'rim', 'crash']) {
    for (const pitch of [42, 44]) for (const vel of [0.15, 0.5, 0.93]) {
      for (let i = 0; i < 3; i++) notes.push({ part: 'drums', drum, pitch, vel });
    }
  }
  const player = new JZ.Player();
  const needs = player._needs({ notes, sound: trio });
  assert.equal(needs.length, 310);
  for (const [key] of needs) assert.ok(existsSync(join(__dirname, '..', 'vendor', key + '.mp3')), key);
  const solo = { notes: [notes[0]], piano: true };
  assert.equal(player._needs(solo).length, 2);
  for (const [key] of player._needs(solo)) player.bankMaps[key] = {};
  assert.deepEqual(player._needs(solo), []);
});

test('audio setup can be retried after a failed start', async () => {
  const player = new JZ.Player();
  let attempts = 0;
  player._build = async () => {
    if (++attempts === 1) throw new Error('audio unavailable');
  };
  await assert.rejects(player.init(), /audio unavailable/);
  await Promise.all([player.init(), player.init()]);
  assert.equal(attempts, 2);
});

test('studio preparation shares in-flight downloads and retries a failed sample independently', async () => {
  const player = new JZ.Player();
  const arr = { notes: [{ part: 'melody', pitch: 60, vel: 0.5 }] };
  const requests = [];
  player._fetchBank = async key => {
    requests.push(key);
    if (key.includes('release') && requests.length === 2) throw new Error('offline');
    return {};
  };
  const results = await Promise.all([player.prepare(arr), player.prepare(arr)]);
  assert.deepEqual(results, [['피아노 잔향'], ['피아노 잔향']]);
  assert.deepEqual(await player.prepare(arr), []);
  assert.deepEqual(requests, ['studio/c5/60-8', 'studio/release/60', 'studio/release/60']);
});
