const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const { Midi } = require('../vendor/Midi.js');
global.Midi = Midi;

test('pop rock and reggae change the rhythm without picking another instrument', () => {
  const s = JZ.analyze(JZ.demoInput('fly'));
  for (const [style, program] of [['poprock', 25], ['reggae', 27]]) {
    const a = JZ.arrange(s, { style, form: 'head', swing: 0 });
    const defaults = new Midi(JZ.exportMidi(a));
    assert.deepEqual(defaults.tracks.map(t => t.instrument.number), [66, 0, 32, 32]);
    a.voices = { comp: { program } };
    const m = new Midi(JZ.exportMidi(a));
    assert.equal(m.tracks.find(t => t.name === 'Comping').instrument.number, program);
    const kicks = a.notes.filter(n => n.drum === 'kick' && n.start < 3.9);
    assert.ok(kicks.some(n => Math.abs(n.start - 2) < 0.03));
    if (style === 'reggae') assert.equal(kicks.length, 1);
    else assert.ok(kicks.length > 1);
  }
});

test('each shared style gives the two piano hands a distinct rhythm in both meters', () => {
  for (const id of ['fly', 'river']) {
    const song = JZ.analyze(JZ.demoInput(id));
    const patterns = new Set();
    for (const style of Object.keys(JZ.ENSEMBLE_STYLES)) {
      const a = JZ.arrange(song, { mode: 'piano', style, form: 'head', swing: 0, humanize: 0, impro: 0 });
      assert.equal(a.style, style);
      assert.deepEqual(new Set(a.notes.map(n => n.part)), new Set(['melody', 'comp']));
      const attacks = a.score.notes.filter(n => n.part === 'comp' && n.start >= a.headStart)
        .map(n => n.start - a.headStart);
      const beats = [...new Set(attacks)].sort((x, y) => x - y);
      assert.ok(beats.length && a.notes.every(n => n.dur > 0 && Number.isFinite(n.pitch + n.start + n.vel)));
      if (style === 'rnb') assert.ok(beats.some(t => t % 1 === 0.75));
      if (style === 'reggae') assert.ok(beats.includes(0.5));
      if (style === 'funk') assert.ok(beats.some(t => t % 0.5 === 0.25));
      patterns.add(beats.slice(0, 32).join(','));
    }
    assert.equal(patterns.size, Object.keys(JZ.ENSEMBLE_STYLES).length, id);
  }
});

test('dense multisampling has an independent sample cache', () => {
  const a = JZ.arrangePiano(JZ.analyze(JZ.demoInput('fly')));
  const p = new JZ.Player();
  p.bankMaps['MusyngKite/acoustic_grand_piano'] = {};
  p.setSoundSet('musyng');
  assert.equal(p._needs(a).length, 0);
  p.setSoundSet('detail');
  assert.equal(p._needs(a)[0][0], 'dense:MusyngKite/acoustic_grand_piano');
});
