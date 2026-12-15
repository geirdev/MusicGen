// Optional end-to-end check. See README for the Playwright setup.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { Midi } = require('../vendor/Midi.js');

const url = process.env.MUSICGEN_URL || 'http://127.0.0.1:8765/';
const engine = process.env.MUSICGEN_BROWSER || 'chromium';

async function openPage(t, hash = '') {
  const browser = await ({ chromium, webkit })[engine].launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = new URL(url).origin;
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(url + hash);
  const save = async kind => {
    await page.click('#export');
    const pending = page.waitForEvent('download');
    await page.click('[data-export="' + kind + '"]');
    return fs.readFile(await (await pending).path());
  };
  return { page, errors, save };
}

test(engine + ' local import, edits, export and project restore', async t => {
  const { page, errors, save } = await openPage(t);
  const file = page.locator('#file');

  for (const name of ['greensleeves', 'ode_to_joy', 'twinkle_piano_one_track']) {
    await file.setInputFiles(path.join(__dirname, '..', 'samples', name + '.mid'));
    await page.waitForFunction(n => MusicGen.state.song.name === n, name);
    assert.ok(await page.evaluate(() => MusicGen.state.arr.notes.length > 0));
  }
  await page.click('[data-id=fly]');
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
  await page.click('#to-mix');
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
  await page.click('[data-id=river]');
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
  await page.waitForFunction(s => Number(document.getElementById('seek').value) > s + 0.1, await position());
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

test(engine + ' composing, reusing settings and reopening a composition', async t => {
  const { page, errors, save } = await openPage(t, '#compose');
  assert.equal(await page.isVisible('#view-compose'), true);
  assert.equal(await page.getByRole('tab', { name: '작곡', selected: true }).count(), 1);
  for (const [width, height] of [[701, 768], [375, 667], [320, 740]]) {
    await page.setViewportSize({ width, height });
    const fits = await page.evaluate(() => document.getElementById('c-go').getBoundingClientRect().bottom
      <= document.getElementById('dock').getBoundingClientRect().top);
    assert.ok(fits, 'player covers the compose button at ' + width);
  }

  const choose = (group, value) => page.click('#compose-form label:has([name=c-' + group + '][value="' + value + '"])');
  const settings = () => page.evaluate(() => {
    const form = document.getElementById('compose-form');
    return ['mood', 'key', 'mode', 'meter', 'bars'].map(key => form.elements['c-' + key].value);
  });
  const chosen = ['dreamy', '0', 'minor', '3', '16'];
  await choose('mood', 'dreamy');
  await page.selectOption('#c-key', '0');
  await choose('mode', 'minor');
  await choose('meter', '3');
  await choose('bars', '16');
  assert.equal(await page.evaluate(() => MusicGen.state.source), 'demo');
  await page.click('#c-go');
  assert.deepEqual(await page.evaluate(() => {
    const { composed, key, meter, bars } = MusicGen.state.song;
    return [composed.mood, key.tonic, key.mode, meter, bars];
  }), ['dreamy', 0, 'minor', 3, 16]);
  assert.equal(await page.innerText('#c-go'), '같은 설정으로 다시 작곡');
  const first = await page.evaluateHandle(() => MusicGen.state.song);
  await choose('mood', 'jazzy');
  assert.equal(await page.innerText('#c-go'), '새 곡 작곡하기');
  await page.click('#c-restore');
  assert.deepEqual(await settings(), chosen);
  assert.ok(await page.evaluate(song => MusicGen.state.song === song, first));
  await page.click('#c-go');
  assert.ok(await page.evaluate(song => MusicGen.state.song !== song, first));
  assert.deepEqual(await settings(), chosen);

  const project = await save('project');
  await choose('mood', 'bright');
  await page.selectOption('#c-key', 'auto');
  await choose('mode', 'auto');
  await choose('meter', '4');
  await choose('bars', '32');
  await page.click('#c-go');
  await page.locator('#file').setInputFiles({ name: 'song.musicgen', mimeType: 'application/octet-stream', buffer: project });
  await page.waitForFunction(() => MusicGen.state.song.composed.mood === 'dreamy');
  assert.deepEqual(await settings(), chosen);
  assert.equal(await page.isVisible('#c-restore'), false);
  assert.equal(await page.innerText('#c-go'), '같은 설정으로 다시 작곡');
  await page.click('#to-score');
  await page.waitForSelector('#sheet .measure');
  assert.deepEqual(errors, []);
});

test(engine + ' offline studio playback and stereo export across render boundaries', async t => {
  const { page, errors } = await openPage(t);
  const requests = [];
  page.on('request', r => { if (r.url().includes('/vendor/studio/')) requests.push(r.url()); });
  assert.equal(await page.innerText('#song-title'), 'Fly Me to the Moon');
  assert.equal(await page.locator('#demo-list button').count(), 4);
  await page.click('#play');
  await page.waitForFunction(() => MusicGen.state.playing === 'arr');
  assert.equal(await page.evaluate(() => MusicGen.player._needs(MusicGen.state.arr).length), 0);
  assert.ok(requests.length > 0 && requests.length < 310);
  assert.equal(requests.length, new Set(requests).size);
  await page.click('#original');
  await page.waitForFunction(() => MusicGen.state.playing === 'original');
  await page.waitForFunction(() => !!MusicGen.player.g.insts['original:studio/c5']);
  await page.click('#stop');

  const count = requests.length;
  const stats = await page.evaluate(async () => {
    const { player, state } = MusicGen;
    const a = state.arr;
    const notes = a.notes.filter(n => n.start < 20);
    const file = await JZ.renderFile({ ...a, notes, total: 20 }, {
      kind: 'wav', signal: new AbortController().signal, setKey: player.setKey, buffers: player.bankMaps,
      eq: player.eq, mix: player.mix, muted: {}, onProgress() {}, onStatus() {},
    });
    const data = new DataView(await file.arrayBuffer());
    const rate = data.getUint32(24, true);
    let peak = 0, sum = 0, side = 0, boundary = 0, later = 0;
    for (let i = 44; i < data.byteLength; i += 4) {
      const l = data.getInt16(i, true) / 32768;
      const r = data.getInt16(i + 2, true) / 32768;
      const t = (i - 44) / (rate * 4);
      peak = Math.max(peak, Math.abs(l), Math.abs(r));
      sum += l * l + r * r;
      side += (l - r) ** 2;
      if (Math.abs(t - 5) < 0.05) boundary += l * l + r * r;
      if (t > 8 && t < 9) later += l * l + r * r;
    }
    return { rate, channels: data.getUint16(22, true), peak, stereo: side / sum, boundary, later };
  });
  assert.equal(stats.rate, 44100);
  assert.equal(stats.channels, 2);
  assert.ok(stats.peak > 0.05 && stats.peak < 0.892);
  assert.ok(stats.stereo > 0.05, 'stereo recordings were mixed down to mono');
  assert.ok(stats.boundary > 0.01 && stats.later > 1, 'missing music at or after the 5s boundary');
  assert.equal(requests.length, count, 'render should reuse decoded samples');
  assert.deepEqual(errors, []);
});

test(engine + ' MIDI original, per-track voices, arranged parts, project recovery and offline audio', async t => {
  require('./engine.cjs');
  const combo = require('./midi-fixture.cjs');
  const bytes = combo();
  const { page, errors, save } = await openPage(t, '#sound');
  const open = (name, buffer) => page.locator('#file').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  const click = id => page.click('#' + id);
  const set = (id, value) => page.selectOption('#voice-' + id, value);
  const selected = id => page.inputValue('#voice-' + id);
  const read = bytes => new Midi(bytes).tracks.map(tr => [tr.channel, tr.instrument.number]);
  await open('Combo.mid', bytes);
  await page.waitForSelector('#sound-original[aria-pressed=true]');
  assert.equal(await page.locator('.voice-row').count(), 3);
  assert.equal(await page.locator('#voice-0-program option').count(), 129);
  assert.equal(await page.locator('#voice-2-program option').count(), 14);
  assert.equal(await page.innerText('#total-time'), '0:10');
  await click('play');
  await page.waitForFunction(() => MusicGen.state.playing === 'original' && Math.max(...MusicGen.player.analyser().getValue()) > -80);
  await click('stop');
  assert.deepEqual(await save('midi'), bytes);
  const wav = await save('wav');
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.length, 44 + 13 * 44100 * 4);
  let left = 0, right = 0;
  for (let i = 44; i < wav.length; i += 4) {
    left += wav.readInt16LE(i) ** 2;
    right += wav.readInt16LE(i + 2) ** 2;
  }
  assert.ok(left > right * 1.5 && right > 1e6, 'the source MIDI pan should be audible');
  await set('0-program', '56');
  await set('1-program', '32');
  await set('1-set', 'studio');
  await set('2-program', '40');
  assert.deepEqual(read(await save('midi')), [[2, 56], [4, 32], [9, 40]]);
  await click('play');
  await page.waitForFunction(() => MusicGen.state.playing === 'original' && MusicGen.player.g.insts['original:studio/bass:4']);
  await click('sound-arranged');
  await page.waitForFunction(() => MusicGen.state.playing === 'arr');
  await click('stop');
  assert.equal(await selected('mode'), 'original');
  assert.equal(await page.locator('.voice-row').count(), 3);
  assert.match(await page.innerText('#voice-track0-program option:checked'), /원곡 · 트럼펫/);
  assert.match(await page.innerText('#voice-track1-set option:checked'), /Meatbass/);
  assert.deepEqual(read(await save('midi')), [[2, 56], [4, 32], [9, 40]]);
  await set('track0-program', '48');
  await set('track0-set', 'gs');
  await click('to-sets');
  await page.click('.set-card:has(input[value=studio])');
  await click('to-voices');
  assert.deepEqual(read(await save('midi')), [[2, 48], [4, 32], [9, 40]]);
  await click('sound-original');
  assert.equal(await selected('1-set'), 'studio');
  const project = await save('project');
  await click('to-listen');
  await page.click('[data-id=fly]');
  await open('Combo.musicgen', project);
  await page.waitForFunction(() => MusicGen.state.source === 'midi' && !document.querySelector('dialog[open]'));
  await click('to-sound');
  assert.equal(await selected('0-program'), '56');
  assert.equal(await selected('1-set'), 'studio');
  assert.equal(await selected('2-program'), '40');
  await click('voice-reset');
  assert.deepEqual(await save('midi'), bytes);
  await click('sound-arranged');
  assert.equal(await selected('track0-program'), '48');
  assert.equal(await selected('track0-set'), 'gs');
  assert.equal(await page.evaluate(() => MusicGen.state.arr.setKey), 'studio');
  for (const mode of ['piano', 'band', 'orchestra', 'original']) {
    await set('mode', mode);
    assert.equal(await page.evaluate(() => MusicGen.state.arr.setKey), 'studio');
  }
  assert.equal(await selected('track0-set'), 'gs');
  assert.deepEqual(read(await save('midi')), [[2, 48], [4, 33], [9, 32]]);
  await click('voice-reset');
  assert.equal(await page.evaluate(() => MusicGen.state.arr.setKey), 'gs');
  assert.equal(await selected('track0-program'), '');
  assert.match(await page.innerText('#voice-rows'), /악기 변경 있음/);
  for (const width of [320, 390, 720, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await click('to-listen');
  await click('open-library');
  await click('midi-example');
  await page.waitForSelector('#sound-original[aria-pressed=true]');
  assert.equal(await page.locator('.voice-row').count(), 4);
  assert.equal(await selected('0-program'), '');
  assert.match(await page.innerText('#voice-rows'), /테너 색소폰/);
  assert.deepEqual(await page.evaluate(() => [...new Set(MusicGen.state.midi.notes.filter(n => n.track === 0).map(n => n.program))]), [66, 59]);
  assert.deepEqual(errors, []);
});

test(engine + ' instrumentation choices retain the imported arrangement through playback, edits and saving', async t => {
  const JZ = require('./engine.cjs');
  const { page, errors, save } = await openPage(t, '#arrange');
  const click = id => page.click('#' + id);
  const count = () => page.locator('.voice-row').count();
  const current = async () => JZ.importMidi(await save('midi'), 'Export');
  const expected = [[0, 66], [1, 4], [2, 32], [9, 32]];
  function checkOriginal(input) {
    assert.deepEqual(input.tracks.slice(0, 4).map(t => [t.channel, t.program]), expected);
    assert.deepEqual([...new Set(input.notes.filter(n => !n.track).map(n => n.program))], [66, 59]);
    assert.deepEqual(input.tracks.slice(0, 4).map(t => t.name), ['Melody', 'Chords', 'Bass', 'Drums']);
  }
  function checkJazz(input) {
    assert.deepEqual(input.tracks.map(t => [t.channel, t.program]), [[0, 56], [1, 0], [2, 32], [9, 32]]);
    assert.deepEqual(input.tracks.map(t => t.name), ['Melody', 'Chords', 'Bass', 'Drums']);
    assert.ok(input.notes.every(n => n.program === input.tracks[n.track].program && !n.bank));
  }
  const style = () => page.inputValue('#style-list input:checked');
  async function checkGroove(arranged) {
    assert.equal(await style(), 'rnb');
    assert.equal(await page.evaluate(() => MusicGen.state.arr.style), 'rnb');
    const starts = await page.evaluate(() => {
      const { arr } = MusicGen.state;
      return arr.sections.filter(s => s.kind !== 'ending').map(s => s.start);
    });
    assert.equal(starts.length, 4);
    for (const start of starts) {
      // All R&B kick patterns anticipate beat four. The source instead plays straight beats one and three.
      const kicks = arranged.notes.filter(n => n.track === 3 && n.pitch === 36).map(n => n.start - start);
      assert.ok(kicks.some(t => Math.abs(t - 2.5) < 0.05), 'missing R&B kick at ' + start);
      assert.ok(!kicks.some(t => Math.abs(t - 2) < 0.05), 'source beat doubled at ' + start);
    }
  }
  await click('tab-piano');
  await click('open-library');
  await click('midi-example');
  await page.waitForSelector('#sound-original[aria-pressed=true]');
  await click('to-arrange');
  assert.equal(await page.getAttribute('#tab-original', 'aria-pressed'), 'true');
  assert.equal(await style(), 'plain');
  await page.click('#style-list label:has([value=bossa])');
  assert.equal(await page.getAttribute('#original', 'aria-pressed'), 'false');
  await click('reroll');
  checkOriginal(await current());
  await click('tab-band');
  assert.equal(await style(), 'bossa');
  checkJazz(await current());
  await page.click('#style-list label:has([value=rnb])');
  assert.match(await page.innerText('#ensemble-help'), /R&B/);
  const arranged = await current();
  checkJazz(arranged);
  await checkGroove(arranged);
  await page.focus('#tab-band');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getAttribute('#tab-orchestra', 'aria-pressed'), 'true');
  await click('ensemble-edit');
  assert.equal(await count(), 9);
  assert.equal(await page.inputValue('#voice-mode'), 'orchestra');
  const orchestra = await current();
  checkOriginal(orchestra);
  await checkGroove(orchestra);
  assert.deepEqual(orchestra.tracks.slice(4).map(t => t.program), [48, 42, 73, 60, 46]);
  await page.selectOption('#voice-flute-program', '68');
  await click('to-mix');
  assert.equal(await page.locator('.mix-row').count(), 9);
  await page.fill('#mix-flute-pan', '-80');
  await page.click('.mix-row:has(#mix-flute-pan) button');
  const solo = await current();
  assert.deepEqual(solo.tracks.map(t => [t.name, t.channel, t.program]), [['플루트', 5, 68]]);
  const wav = await save('wav');
  let left = 0, right = 0;
  for (let i = 44; i < wav.length; i += 4) {
    left += wav.readInt16LE(i) ** 2;
    right += wav.readInt16LE(i + 2) ** 2;
  }
  assert.ok(left > right * 1.5 && right > 1e6, 'the orchestral track should be audible and panned');
  const project = await save('project');
  await click('to-voices');
  await page.selectOption('#voice-mode', 'piano');
  assert.equal(await style(), 'rnb');
  assert.equal(await page.evaluate(() => MusicGen.state.arr.genre), 'rnb');
  assert.equal(await count(), 2);
  assert.deepEqual((await current()).tracks.map(t => t.program), [0, 0]);
  await page.selectOption('#voice-mode', 'original');
  assert.equal(await count(), 4);
  const original = await current();
  checkOriginal(original);
  await checkGroove(original);
  const music = a => a.notes.map(n => [n.track, n.pitch, n.start, n.dur, n.vel]);
  assert.deepEqual(music(arranged), music(original));
  await page.locator('#file').setInputFiles({ name: 'saved.musicgen', mimeType: 'application/octet-stream', buffer: project });
  await page.waitForSelector('#voice-flute-program');
  assert.equal(await page.inputValue('#voice-flute-program'), '68');
  assert.equal(await page.inputValue('#mix-flute-pan'), '-80');
  assert.deepEqual((await current()).notes, solo.notes);
  await click('to-mix');
  await click('mix-reset');
  checkOriginal(await current());
  await checkGroove(await current());
  for (const width of [320, 390, 720, 1024]) {
    await page.setViewportSize({ width, height: 850 });
    for (const target of ['to-arrange', 'ensemble-edit', 'to-mix']) {
      await click(target);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), target + ' at ' + width);
    }
  }
  assert.deepEqual(errors, []);
});

test(engine + ' style and instrument choices remain independent across tabs, playback and a project reload', async t => {
  const { page, errors, save } = await openPage(t, '#arrange');
  const click = id => page.click('#' + id);
  const style = key => page.click('#style-list label:has([value=' + key + '])');
  const controls = () => page.evaluate(() => {
    const { opts, arr, timeScale } = MusicGen.state;
    const selected = name => document.querySelector('input[name=' + name + ']:checked').value;
    return {
      style: selected('style'), playingStyle: arr.style, tempo: arr.bpm, swing: opts.swing, timeScale,
      harmony: selected('harmony'), form: selected('form'), seed: MusicGen.state.seed,
      choices: [...document.querySelectorAll('#style-list input')].map(r => r.value),
    };
  });
  await style('rnb');
  await page.fill('#tempo', '87');
  await page.fill('#swing', '37');
  await page.click('#harmony label:has([value=reharm])');
  await page.click('#form label:has([value=head])');
  const saved = await controls();
  assert.deepEqual([saved.style, saved.tempo, saved.swing, saved.harmony, saved.form], ['rnb', 87, 0.37, 'reharm', 'head']);
  assert.equal(saved.timeScale, 0.5);
  assert.equal(saved.choices.length, 10);
  for (const mode of ['original', 'orchestra', 'piano']) {
    await click('tab-' + mode);
    assert.deepEqual(await controls(), saved);
    assert.equal(await page.inputValue('#voice-mode'), mode);
    assert.equal(await page.innerText('#active-style'), 'R&B');
  }
  await click('to-practice');
  await page.selectOption('#piano-technique', 'newage');
  await page.selectOption('#difficulty', 'intermediate');
  assert.deepEqual(await controls(), saved);
  const project = await save('project');
  await click('ensemble-edit');
  for (const mode of ['original', 'orchestra', 'band']) {
    await page.selectOption('#voice-mode', mode);
    assert.deepEqual(await controls(), saved);
    assert.equal(await page.getAttribute('#tab-' + mode, 'aria-pressed'), 'true');
  }
  await page.selectOption('#voice-comp-program', '27');
  await page.selectOption('#voice-comp-set', 'gs');
  await click('to-arrange');
  for (const key of ['reggae', 'bossa', 'funk']) {
    await style(key);
    const a = await page.evaluate(() => {
      const { state, player } = MusicGen;
      const n = player._events(state.arr).find(n => n.part === 'comp');
      return [state.mode, state.arr.style, n.voice.program, n.voice.key, JZ.partPrograms(state.arr).bass];
    });
    assert.deepEqual(a, ['band', key, 27, 'gs', 32]);
  }
  const track = new Midi(await save('midi')).tracks.find(t => t.name === 'Comping');
  assert.equal(track.instrument.number, 27);
  await page.locator('#file').setInputFiles({ name: 'hands.musicgen', mimeType: 'application/octet-stream', buffer: project });
  await page.waitForFunction(() => MusicGen.state.arr.piano && !document.querySelector('dialog[open]'));
  assert.deepEqual(await controls(), saved);
  assert.equal(await page.inputValue('#piano-technique'), 'newage');
  assert.equal(await page.inputValue('#difficulty'), 'intermediate');
  await click('original');
  await page.waitForFunction(() => MusicGen.state.playing === 'original');
  await style('rnb');
  await page.waitForFunction(() => MusicGen.state.playing === 'arr');
  assert.deepEqual(await controls(), saved);
  await click('stop');
  await click('tab-original');
  assert.deepEqual(await controls(), saved);
  assert.deepEqual(errors, []);
});

test(engine + ' jazz programs switch with the players and survive changes, reset and project reload', async t => {
  const JZ = require('./engine.cjs');
  const { page, errors, save } = await openPage(t, '#arrange');
  const click = id => page.click('#' + id);
  const select = (id, value) => page.selectOption('#voice-' + id, value);
  const label = id => page.innerText('#voice-' + id + '-program option:checked');
  const programs = async () => {
    const file = JZ.importMidi(await save('midi'), 'Export');
    return file.tracks.map(t => t.program);
  };
  await click('open-library');
  await click('midi-example');
  await page.waitForSelector('#sound-original[aria-pressed=true]');
  await click('to-arrange');
  await page.click('#style-list label:has([value=rnb])');
  await page.fill('#tempo', '88');
  await page.fill('#swing', '29');
  await click('ensemble-edit');
  await select('track1-program', '24');
  await select('track2-set', 'studio');
  await click('to-arrange');
  await click('tab-band');
  assert.match(await page.innerText('#ensemble-detail'), /트럼펫, 그랜드 피아노, 더블베이스, 재즈 드럼/);
  await click('ensemble-edit');
  assert.match(await label('track0'), /재즈 밴드 · 트럼펫/);
  assert.match(await label('track1'), /재즈 밴드 · 그랜드 피아노/);
  assert.equal(await page.inputValue('#voice-track2-set'), 'studio');
  assert.match(await page.innerText('#voice-rows'), /원곡 테너 색소폰/);
  assert.doesNotMatch(await page.innerText('#voice-rows'), /악기 변경 있음/);
  await click('play');
  await page.waitForFunction(() => MusicGen.state.playing === 'arr' && Math.max(...MusicGen.player.analyser().getValue()) > -80);
  await click('stop');
  await select('track0-program', '65');
  await select('track1-program', '26');
  await select('mode', 'original');
  assert.equal(await page.inputValue('#voice-track1-program'), '24');
  assert.match(await label('track0'), /원곡 · 테너 색소폰/);
  assert.match(await page.innerText('#voice-rows'), /악기 변경 있음/);
  assert.deepEqual(await programs(), [66, 24, 32, 32]);
  await select('mode', 'band');
  assert.deepEqual(await programs(), [65, 26, 32, 32]);
  const saved = await save('project');
  await click('voice-reset');
  assert.deepEqual(await programs(), [56, 0, 32, 32]);
  await select('mode', 'original');
  assert.deepEqual(await programs(), [66, 24, 32, 32]);
  await page.locator('#file').setInputFiles({ name: 'jazz.musicgen', mimeType: 'application/octet-stream', buffer: saved });
  await page.waitForFunction(() => MusicGen.state.mode === 'band' && !document.querySelector('dialog[open]'));
  assert.deepEqual(await programs(), [65, 26, 32, 32]);
  assert.equal(await page.inputValue('#voice-track2-set'), 'studio');
  assert.deepEqual(await page.evaluate(() => {
    const { state, player } = MusicGen;
    const events = player._events(state.arr);
    return [state.arr.style, state.arr.bpm, state.opts.swing,
      ...state.arr.tracks.map((_, i) => events.find(n => n.track === i).voice.program)];
  }), ['rnb', 88, 0.29, 65, 26, 32, 32]);
  await select('mode', 'original');
  await click('voice-reset');
  await select('mode', 'band');
  assert.deepEqual(await programs(), [65, 26, 32, 32]);
  await click('to-arrange');
  assert.match(await page.innerText('#ensemble-detail'), /알토 색소폰, 재즈 기타/);
  await page.click('#style-list label:has([value=reggae])');
  assert.deepEqual(await programs(), [65, 26, 32, 32]);
  await click('tab-original');
  assert.deepEqual(await programs(), [66, 4, 32, 32]);
  assert.equal(await page.inputValue('#style-list input:checked'), 'reggae');
  assert.deepEqual(errors, []);
});
