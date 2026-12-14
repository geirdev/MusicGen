// 원곡의 마디 번호로 저장하므로 인트로·솔로 길이와 하프타임이 바뀌어도 같은 곳에 적용된다.
(function (root) {
  const JZ = root.JZ;
  const basic = { maj: 'maj', min: 'min', dom: 'dom7', hdim: 'm7b5', dim: 'dim' };

  function sourceBar(song, index) {
    if (song.overrides?.[index]) return song.overrides[index];
    const start = index * song.meter;
    return song.chords.filter(c => c.start < start + song.meter && c.start + c.dur > start)
      .map(c => ({ root: c.root, type: basic[c.q] }));
  }

  function editBar(song, index, chords) {
    const overrides = { ...song.overrides };
    if (chords) overrides[index] = chords;
    else delete overrides[index];
    return { ...song, overrides };
  }

  function applyOverrides(song, chords) {
    if (!song.overrides) return chords;
    const length = song.meter * (song.timeScale || 1);
    const out = [];
    let i = 0, cursor = 0;
    const copyUntil = end => {
      while (i < chords.length && chords[i].start < end) {
        const c = chords[i], start = Math.max(cursor, c.start), stop = c.start + c.dur;
        if (Math.min(stop, end) > start) out.push({ ...c, start, dur: Math.min(stop, end) - start });
        if (stop > end) break;
        i++;
      }
    };
    for (const [bar, group] of Object.entries(song.overrides)) {
      const start = Number(bar) * length;
      copyUntil(start);
      const dur = length / group.length;
      group.forEach(({ root, type }, j) => out.push({ root, type, start: start + j * dur, dur, locked: true }));
      cursor = start + length;
    }
    copyUntil(Infinity);
    return out;
  }

  function suggestions(song, index) {
    const from = index * song.meter;
    const notes = JZ.ARR.melodyIn(song.melody, from, from + song.meter);
    const current = sourceBar(song, index)[0];
    const next = sourceBar(song, (index + 1) % song.bars)[0];
    const candidates = [];
    for (const type of ['maj7', 'm7', 'dom7', 'm9', 'sus', 'dim7']) {
      for (let root = 0; root < 12; root++) {
        if (root === current.root) continue;
        const resolves = type === 'dom7' && [5, 11].includes(JZ.mod12(next.root - root));
        const affinity = notes.reduce((s, n) => s + (JZ.TYPES[type].tones.includes(JZ.mod12(n.pitch - root)) ? n.dur : 0), 0);
        const score = JZ.ARR.clash(type, root, notes) - 0.03 * affinity - (resolves ? 0.1 : 0);
        candidates.push({ root, type, score });
      }
    }
    const seen = new Set();
    return candidates.sort((a, b) => a.score - b.score).filter(c => !seen.has(c.root) && seen.add(c.root)).slice(0, 3);
  }

  function createEditor(getSong, onChange) {
    const $ = id => document.getElementById(id);
    const past = [], future = [];
    let index = 0;
    const dialog = $('chord-dialog');
    const parts = ['first', 'second'].map(prefix => {
      const note = $(prefix + '-root'), quality = $(prefix + '-quality');
      for (const [type, t] of Object.entries(JZ.TYPES)) quality.add(new Option(t.sym || '장3화음', type));
      return {
        set(c) {
          const names = JZ.spelling(getSong().key);
          note.replaceChildren(...names.map((name, i) => new Option(name, i)));
          note.value = c.root;
          quality.value = c.type;
        },
        get: () => ({ root: +note.value, type: quality.value }),
      };
    });
    function split(on) {
      $('split-chord').checked = on;
      $('second-chord').hidden = !on;
    }
    $('split-chord').onchange = e => split(e.target.checked);
    function open(i) {
      index = i;
      const song = getSong(), group = sourceBar(song, i);
      $('chord-title').textContent = '원곡 ' + (i + 1) + '마디';
      $('clear-chord').disabled = !song.overrides?.[i];
      parts[0].set(group[0]);
      parts[1].set(group[1] || group[0]);
      split(group.length > 1);
      $('suggestions').replaceChildren(...suggestions(song, i).map(c => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ghost small';
        b.textContent = JZ.chordSymbol(c, JZ.spelling(song.key));
        b.onclick = () => { parts[0].set(c); split(false); };
        return b;
      }));
      dialog.showModal();
    }
    const mood = $('phrase-mood');
    for (const [key, def] of Object.entries(JZ.COMPOSE_MOODS)) mood.add(new Option(def.name, key));
    const seed = () => Math.floor(Math.random() * 1e9);
    const range = () => {
      const bars = getSong().bars;
      const first = Math.min(bars, Math.max(1, Math.floor(+$('phrase-from').value || 1)));
      const last = Math.min(bars, Math.max(first, Math.floor(+$('phrase-to').value || first)));
      $('phrase-from').value = first;
      $('phrase-to').value = last;
      return [first - 1, last];
    };
    $('rewrite').onclick = () => change(JZ.recomposeRange(getSong(), ...range(), mood.value, seed()));
    $('transpose').onclick = () => change(JZ.transposeRange(getSong(), ...range(), +$('semitones').value));
    $('extend').onclick = () => attempt(() => JZ.extendSong(getSong(), mood.value, seed()));
    function attempt(fn) {
      try { change(fn()); }
      catch (e) { $('edit-error').textContent = e.message; }
    }
    function drawSections(song) {
      $('edit-error').textContent = '';
      $('phrase-from').max = $('phrase-to').max = song.bars;
      range();
      const sections = JZ.sectionsOf(song);
      const list = $('sections');
      list.replaceChildren();
      sections.forEach((s, i) => {
        const row = document.createElement('div');
        const b = s.start / song.meter + 1;
        const select = document.createElement('button');
        select.type = 'button';
        select.textContent = s.name + ' · ' + b + '–' + (b + s.bars - 1) + '마디';
        select.onclick = () => {
          $('phrase-from').value = b;
          $('phrase-to').value = b + s.bars - 1;
          $('phrase-from').focus();
        };
        row.append(select);
        const actions = [
          ['←', '앞으로', i === 0, a => a.splice(i - 1, 2, i, i - 1)],
          ['→', '뒤로', i === sections.length - 1, a => a.splice(i, 2, i + 1, i)],
          ['복제', '복제', false, a => a.splice(i, 0, i)],
          ['삭제', '삭제', sections.length === 1, a => a.splice(i, 1)],
        ];
        for (const [label, action, disabled, mutate] of actions) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = label;
          btn.setAttribute('aria-label', (i + 1) + '번 구간 ' + action);
          btn.disabled = disabled;
          btn.onclick = () => {
            const order = sections.map((_, j) => j);
            mutate(order);
            attempt(() => JZ.orderSections(song, order));
          };
          row.append(btn);
        }
        list.append(row);
      });
    }
    function draw() {
      $('undo').disabled = !past.length;
      $('redo').disabled = !future.length;
      const song = getSong();
      if (!song || $('view-edit').hidden) return;
      if (!$('view-structure').hidden) drawSections(song);
      if ($('view-chords').hidden) return;
      const names = JZ.spelling(song.key);
      const grid = $('source-bars');
      grid.replaceChildren();
      for (let i = 0; i < song.bars; i++) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'bar';
        const locked = !!song.overrides?.[i];
        button.classList.toggle('locked', locked);
        const symbols = sourceBar(song, i).map(c => JZ.chordSymbol(c, names)).join(' · ');
        button.textContent = (i + 1) + '   ' + symbols;
        button.setAttribute('aria-label', (i + 1) + '마디 ' + symbols + (locked ? ' 고정됨' : '') + ' 편집');
        button.onclick = () => open(i);
        grid.appendChild(button);
      }
    }
    function change(song) {
      past.push(getSong());
      if (past.length > 40) past.shift();
      future.length = 0;
      onChange(song);
      draw();
    }
    function move(from, to) {
      if (!from.length) return;
      to.push(getSong());
      onChange(from.pop());
      draw();
    }
    $('undo').onclick = () => move(past, future);
    $('redo').onclick = () => move(future, past);
    $('chord-form').onsubmit = e => {
      e.preventDefault();
      dialog.close();
      change(editBar(getSong(), index, parts.slice(0, $('split-chord').checked ? 2 : 1).map(p => p.get())));
    };
    $('clear-chord').onclick = () => { dialog.close(); change(editBar(getSong(), index, null)); };
    $('cancel-chord').onclick = () => dialog.close();
    return {
      change, draw,
      reset() {
        past.length = future.length = 0;
        mood.value = getSong().composed?.mood || 'bright';
        $('phrase-from').value = 1;
        $('phrase-to').value = Math.min(4, getSong().bars);
        draw();
      },
    };
  }

  Object.assign(JZ, { applyOverrides, editBar, sourceBar, createEditor });
})(typeof window !== 'undefined' ? window : globalThis);
