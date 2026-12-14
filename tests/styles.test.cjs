const { test } = require('node:test');
const assert = require('node:assert/strict');
const JZ = require('./engine.cjs');
const { Midi } = require('../vendor/Midi.js');
global.Midi = Midi;

test('pop rock and reggae export their distinct guitar programs and drum patterns', () => {
  const s = JZ.analyze(JZ.demoInput('twinkle'));
  for (const [style, program] of [['poprock', 25], ['reggae', 27]]) {
    const a = JZ.arrange(s, { style, form: 'head', swing: 0 });
    const m = new Midi(JZ.exportMidi(a));
    assert.equal(m.tracks.find(t => t.name === 'Comping').instrument.number, program);
    const kicks = a.notes.filter(n => n.drum === 'kick' && n.start < 3.9);
    assert.ok(kicks.some(n => Math.abs(n.start - 2) < 0.03));
    if (style === 'reggae') assert.equal(kicks.length, 1);
    else assert.ok(kicks.length > 1);
  }
});

test('dense multisampling has an independent sample cache', () => {
  const a = JZ.arrangePiano(JZ.analyze(JZ.demoInput('twinkle')));
  const p = new JZ.Player();
  p.bankMaps['MusyngKite/acoustic_grand_piano'] = {};
  p.setSoundSet('musyng');
  assert.equal(p._needs(a).length, 0);
  p.setSoundSet('detail');
  assert.equal(p._needs(a)[0][0], 'dense:MusyngKite/acoustic_grand_piano');
});
