// Optional end-to-end check. See README for the Playwright setup.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { Midi } = require('../vendor/Midi.js');

const url = process.env.MUSICGEN_URL || 'http://127.0.0.1:8765/';
const engine = process.env.MUSICGEN_BROWSER || 'chromium';

async function openPage(t) {
  const browser = await ({ chromium, webkit })[engine].launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = new URL(url).origin;
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(url);
  return { page, errors };
}

test(engine + ' local import, edits, export and project restore', async t => {
  const { page, errors } = await openPage(t);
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

test(engine + ' listening, score navigation and playback across workspaces', async t => {
  const { page, errors } = await openPage(t);
  const click = id => page.click('#' + id);
  const position = () => page.evaluate(() => Number(document.getElementById('seek').value));
  const current = () => page.locator('main > [role=tabpanel]:visible').getAttribute('id');
  assert.equal(await current(), 'view-listen');
  assert.equal(await page.locator('#navigation [role=tab]').count(), 7);
  assert.equal(await page.locator('#view-listen #play').isVisible(), true);
  assert.equal(await page.locator('#style-list').isVisible(), false);
  assert.equal(await page.locator('script[src*="abcjs"]').count(), 0);

  await page.focus('#to-listen');
  await page.keyboard.press('ArrowRight');
  assert.equal(await current(), 'view-score');
  await page.waitForSelector('#sheet .measure');
  assert.equal(await page.locator('#sheet .abcjs-note.abcjs-v1').count(), 0);
  const firstPage = await page.innerText('#page-number');
  await click('next-page');
  assert.notEqual(await page.innerText('#page-number'), firstPage);
  await page.locator('.measure').first().click();
  await page.waitForSelector('.measure.current');
  const bar = await page.locator('.measure.current').getAttribute('data-bar');
  const start = await position();
  await click('to-chart');
  await page.waitForSelector('#chart .now');
  assert.equal((await page.locator('#chart .now').getAttribute('aria-label')).split('마디')[0], bar);
  await click('to-roll');
  await page.waitForSelector('.playhead:visible');
  await page.focus('#to-roll');
  await page.keyboard.press('ArrowRight');
  assert.equal(await current(), 'view-compose');
  await page.click('#mood-list label:has([value="calm"])');
  await page.waitForFunction(s => Number(document.getElementById('seek').value) > s + 0.1, start);
  await click('play');
  const paused = await position();
  assert.ok(paused > start);
  await click('dock-title');
  assert.equal(await position(), paused);
  await click('forward');
  assert.ok(Math.abs(await position() - paused - 10) < 0.1);
  await click('play');
  await page.waitForFunction(s => Number(document.getElementById('seek').value) > s + 10.1, paused);
  await click('stop');
  assert.equal(await position(), 0);

  await click('to-arrange');
  await click('tab-piano');
  await click('to-score');
  await click('to-sheet');
  await page.waitForSelector('#sheet .abcjs-note.abcjs-v1');
  await page.uncheck('#simplify');
  await page.selectOption('#zoom', '1.25');
  await click('to-sound');
  await click('to-eq');
  await page.waitForFunction(() => document.getElementById('eq-canvas').width > 0);
  await page.goBack();
  await page.waitForSelector('#view-score:visible');
  assert.equal(await page.isChecked('#simplify'), false);
  assert.equal(await page.inputValue('#zoom'), '1.25');

  for (const width of [390, 320, 1024]) {
    await page.setViewportSize({ width, height: 820 });
    for (const view of ['compose', 'arrange', 'edit', 'sound', 'score', 'roll', 'listen']) {
      await click('to-' + view);
      assert.equal(await current(), 'view-' + view);
      if (view === 'arrange' && width < 960) {
        await click('to-styles');
        assert.equal(await page.isVisible('#tempo'), false);
        await click('to-settings');
        assert.equal(await page.isVisible('#style-list'), false);
        assert.equal(await page.isVisible('#tempo'), true);
      }
      const fullWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(fullWidth <= width, view + ' overflows at ' + width);
    }
  }
  await click('open-library');
  assert.equal(await page.isVisible('#library #drop'), true);
  assert.doesNotMatch(await page.innerText('#library'), /작곡/);
  await click('library-close');
  await click('to-compose');
  assert.equal(await page.isChecked('input[name=c-mood][value=calm]'), true);
  await click('c-go');
  assert.equal(await current(), 'view-compose');
  assert.equal(await page.evaluate(() => MusicGen.state.source), 'composed');
  assert.equal(await page.evaluate(() => MusicGen.state.song.composed.mood), 'calm');
  assert.deepEqual(errors, []);
});
