// Optional end-to-end check. See README for the Playwright setup.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { Midi } = require('../vendor/Midi.js');

const url = process.env.MUSICGEN_URL || 'http://127.0.0.1:8765/';
const engine = process.env.MUSICGEN_BROWSER || 'chromium';

test(engine + ' local import, edits, export and project restore', async t => {
  const browser = await ({ chromium, webkit })[engine].launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = new URL(url).origin;
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(url);
  const file = page.locator('#file');
  const save = async kind => {
    await page.click('#export');
    const pending = page.waitForEvent('download');
    await page.click('[data-export="' + kind + '"]');
    return fs.readFile(await (await pending).path());
  };

  for (const name of ['greensleeves', 'ode_to_joy', 'twinkle_piano_one_track']) {
    await file.setInputFiles(path.join(__dirname, '..', 'samples', name + '.mid'));
    await page.waitForFunction(n => MusicGen.state.song.name === n, name);
    assert.ok(await page.evaluate(() => MusicGen.state.arr.notes.length > 0));
  }
  await page.click('[data-id=twinkle]');
  await page.click('#to-edit');
  await page.click('#source-bars button:first-child');
  await page.selectOption('#first-root', '6');
  await page.selectOption('#first-quality', 'm9');
  await page.click('#chord-form [type=submit]');
  const first = () => page.evaluate(() => {
    const a = MusicGen.state.arr;
    return a.chords.find(c => c.start === a.headStart).symbol;
  });
  assert.equal(await first(), 'F#m9');
  await page.click('#undo');
  assert.notEqual(await first(), 'F#m9');
  await page.click('#redo');
  await page.click('#to-structure');
  await page.click('#extend');
  await page.click('#to-arrange');
  await page.click('#tab-piano');
  assert.equal(await first(), 'F#m9');
  await page.click('#to-practice');
  await page.selectOption('#difficulty', 'intermediate');
  await page.check('#pedal');
  await page.click('#to-sound');
  await page.fill('#mix-comp-db', '-12');
  await page.click('#repeat');
  await page.check('#loop');
  await page.click('#loop-done');
  await page.click('#to-arrange');
  await page.click('#reroll');

  // Trigger an export inside the same event loop turn as the final slider input.
  const midi = page.waitForEvent('download');
  await page.evaluate(() => {
    const tempo = document.getElementById('tempo');
    tempo.value = 117;
    tempo.dispatchEvent(new Event('input'));
    document.getElementById('export').click();
    document.querySelector('[data-export=midi]').click();
  });
  const parsed = new Midi(await fs.readFile(await (await midi).path()));
  assert.equal(Math.round(parsed.header.tempos[0].bpm), 117);
  assert.equal(parsed.tracks.length, 2);
  assert.ok(parsed.tracks[0].controlChanges[64].length);

  const snapshot = () => page.evaluate(() => {
    const { state, player } = MusicGen;
    return JSON.stringify([state.arr.notes, state.opts, state.seed, player.mix, document.getElementById('loop').checked]);
  });
  const before = await snapshot();
  const project = await save('project');
  await page.click('#tab-band');
  await page.click('#to-sound');
  await page.click('#mix-reset');
  await page.click('#to-listen');
  await page.click('[data-id=ode]');
  await file.setInputFiles({ name: 'roundtrip.musicgen', mimeType: 'application/octet-stream', buffer: project });
  await page.waitForFunction(() => MusicGen.state.mode === 'piano' && !document.getElementById('progress-dialog').open);
  assert.ok(await snapshot() === before, 'reopening changed the arrangement or settings');
  assert.equal(await page.isDisabled('#undo'), true);

  const score = await save('score');
  const info = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return [doc.documentElement.tagName, doc.querySelector('staves')?.textContent, !!doc.querySelector('pedal')];
  }, score.toString('utf8'));
  assert.deepEqual(info, ['score-partwise', '2', true]);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width);
  }
  assert.deepEqual(errors, []);
});
