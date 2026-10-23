// 화면 연결: 파일 불러오기, 설정, 재생, 내보내기.
(function () {
  const JZ = window.JZ;
  const $ = (id) => document.getElementById(id);

  const state = {
    song: null,
    arr: null,
    seed: 1,
    mode: null, // 'jazz' | 'original' | null
    opts: { style: 'swing', swing: 0.6, impro: 0.55, harmony: 'tension', form: 'solo', bass: 'auto', tempo: 120 },
  };
  // 원곡 템포를 스타일에 맞춘다 (필요하면 박 단위를 2배·절반으로 바꿔 실제 빠르기는 유지)
  function fitTempo() {
    const fit = JZ.fitTempo(state.song.bpm, JZ.STYLES[state.opts.style]);
    state.timeScale = fit.factor;
    $('tempo').value = fit.tempo;
  }
  const player = new JZ.Player();
  const roll = new JZ.Roll($('roll'), $('roll-canvas'), (beat) => playJazz(beat));
  let chart = null;

  // ---------- 상태 표시 ----------

  function setStatus(text, isError) {
    $('status').textContent = text;
    $('status').classList.toggle('error', !!isError);
  }

  const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

  function renderFacts() {
    const { song, arr } = state;
    const items = [
      ['조성', JZ.keyName(song.key)],
      ['박자', `${song.meter}/4`],
      ['원곡', `${song.bars}마디, ${song.bpm} BPM`],
      ['편곡', `${arr.bpm} BPM${state.timeScale === 2 ? ' (두 배 단위)' : state.timeScale === 0.5 ? ' (하프타임)' : ''}, ${fmtTime((arr.total * 60) / arr.bpm)}`],
    ];
    $('facts').innerHTML = items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  }

  function setTitle(name) {
    $('song-title').textContent = name;
    document.title = `${name} — MusicGen Jazz`;
    fitTitle();
  }

  // 제목은 단어가 잘리지 않는 선에서 최대한 크게
  function fitTitle() {
    const el = $('song-title');
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth + 1 && size > 32) {
      size -= 4;
      el.style.fontSize = size + 'px';
    }
  }
  window.addEventListener('resize', fitTitle);
  if (document.fonts) document.fonts.ready.then(fitTitle);

  // ---------- 곡 불러오기 ----------

  function loadInput(input) {
    const song = JZ.analyze(input);
    if (!song.melody.length) throw new Error('멜로디로 쓸 음을 찾지 못했습니다.');
    stop();
    state.input = input;
    state.song = song;
    state.seed = 1;
    fitTempo();
    syncOutputs();
    readOpts();
    setTitle(song.name);
    buildTrackPicker();
    regenerate();
  }

  // ---------- 멜로디 트랙 ----------

  const trackLabel = (id) => {
    const t = (state.input.tracks || [])[id] || {};
    const name = t.name && t.name !== t.instrument ? t.name : '';
    return `${id + 1}번 ${[name, t.instrument].filter(Boolean).join(' / ') || '트랙'}`;
  };

  function describeMelody() {
    const ids = state.song.melodyTracks;
    if (!ids.length) return '';
    const [main, ...rest] = ids;
    return rest.length ? `${trackLabel(main)}, 빈 곳은 ${rest.map((id) => trackLabel(id).split(' ')[0]).join('·')} 트랙으로 채움` : trackLabel(main);
  }

  // 트랙이 둘 이상이면 멜로디로 쓸 트랙을 직접 고를 수 있다
  function buildTrackPicker() {
    const ranking = state.song.trackRanking || [];
    const sel = $('melody-track');
    $('melody-pick').hidden = ranking.length < 2;
    sel.innerHTML = '';
    sel.appendChild(new Option('자동 (추천)', 'auto'));
    for (const t of ranking) sel.appendChild(new Option(`${trackLabel(t.id)}, ${t.count}음`, String(t.id)));
    sel.value = 'auto';
    $('melody-hint').textContent = `지금: ${describeMelody()}`;
  }

  $('melody-track').addEventListener('change', (e) => {
    const v = e.target.value;
    stop();
    state.song = JZ.analyze(state.input, { melodyTrack: v === 'auto' ? undefined : Number(v) });
    $('melody-hint').textContent = `지금: ${describeMelody()}`;
    regenerate();
    setStatus(`멜로디를 ${v === 'auto' ? '자동 선택' : trackLabel(Number(v))}(으)로 바꿨습니다.`);
  });

  async function loadFile(file) {
    if (!/\.(mid|midi)$/i.test(file.name)) {
      setStatus('MIDI 파일(.mid, .midi)만 불러올 수 있습니다.', true);
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const midi = new Midi(buf);
      const name = file.name.replace(/\.(mid|midi)$/i, '');
      loadInput(JZ.fromMidi(midi, name));
      markDemo(null);
      setStatus(`${JZ.STYLES[state.opts.style].name} 스타일로 편곡했습니다. 멜로디는 ${describeMelody()}. 다르면 왼쪽 '멜로디 트랙'에서 고르세요.`);
    } catch (e) {
      console.error(e);
      setStatus(e.message && /[가-힣]/.test(e.message) ? e.message : '이 파일은 MIDI로 읽을 수 없습니다. 다른 .mid 파일로 시도해 보세요.', true);
    }
  }

  function loadDemo(id) {
    loadInput(JZ.demoInput(id));
    markDemo(id);
  }

  function markDemo(id) {
    for (const b of $('demo-list').children) b.setAttribute('aria-pressed', String(b.dataset.id === id));
  }

  // ---------- 스타일 ----------

  // 스타일을 바꾸면 화면 색, 템포·스윙·화성·구성 기본값이 그 스타일에 맞게 바뀐다
  function applyStyle(key) {
    const S = JZ.STYLES[key];
    state.opts.style = key;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--sleeve', S.palette.sleeve);
    rootStyle.setProperty('--sleeve-deep', S.palette.deep);
    rootStyle.setProperty('--accent', S.palette.accent);
    rootStyle.setProperty('--bass', S.palette.bass);
    $('brand').textContent = `MusicGen ${S.name} 편곡`;
    $('swing').value = Math.round(S.swing * 100);
    $('swing-hint').textContent = S.feel === 0.25 ? '16분음표 뒷박을 얼마나 늦춰 끈적하게 할지' : '8분음표 뒷박을 얼마나 늦춰 튕길지';
    if (state.song) fitTempo();
    for (const name of ['harmony', 'form']) {
      const r = document.querySelector(`input[name="${name}"][value="${S[name]}"]`);
      if (r) r.checked = true;
    }
    // 워킹·투필 선택은 스윙 계열에서만 의미가 있다
    $('bass').hidden = S.bass !== 'jazz';
    for (const r of document.querySelectorAll('input[name="style"]')) r.checked = r.value === key;
    syncOutputs();
    readOpts();
    roll.setPalette();
    regenerate();
  }

  function buildStylePicker() {
    for (const [key, S] of Object.entries(JZ.STYLES)) {
      const label = document.createElement('label');
      label.innerHTML = `<input type="radio" name="style" value="${key}">`
        + `<span class="st-name">${S.name}</span>`
        + `<span class="st-swatch" aria-hidden="true"><i style="background:${S.palette.sleeve}"></i><i style="background:${S.palette.accent}"></i></span>`
        + `<span class="st-blurb">${S.blurb}</span>`
        + `<span class="st-tempo">${S.tempo[0]}–${S.tempo[1]} BPM</span>`;
      label.querySelector('input').addEventListener('change', () => {
        applyStyle(key);
        setStatus(`${S.name} 스타일로 바꿨습니다.`);
      });
      $('style-list').appendChild(label);
    }
  }

  // ---------- 편곡 ----------

  function regenerate() {
    if (!state.song) return;
    const resumeAt = state.mode === 'jazz' ? player.position() : null;
    const song = JZ.rescale(state.song, state.timeScale);
    state.arr = JZ.arrange(song, { ...state.opts, seed: state.seed });
    roll.setData(state.arr, song);
    chart = JZ.renderChart($('chart'), state.arr, (beat) => playJazz(beat));
    renderFacts();
    updateClock(null);
    if (resumeAt != null) playJazz(Math.floor(Math.min(resumeAt, state.arr.total - 1) / state.arr.meter) * state.arr.meter);
  }

  let regenTimer = null;
  function regenerateSoon() {
    clearTimeout(regenTimer);
    regenTimer = setTimeout(regenerate, 220);
  }

  // ---------- 재생 ----------

  async function ensureAudio() {
    if (player._init) return player.init();
    $('play').disabled = true;
    setStatus('피아노 소리를 불러오는 중입니다…');
    try {
      await player.init((s) => {
        if (s === 'fallback') setStatus('피아노 샘플을 받지 못해 합성음으로 연주합니다. 인터넷 연결을 확인해 보세요.', true);
        else if (s === 'ready') setStatus('');
      });
    } finally {
      $('play').disabled = false;
    }
  }

  async function playJazz(fromBeat = 0) {
    if (!state.arr) return;
    await ensureAudio();
    // 나일론 기타·일렉 베이스처럼 스타일에 필요한 샘플은 처음 쓸 때 받는다
    const needs = state.arr.sound;
    $('play').disabled = true;
    try {
      await player.prepare(needs, (msg) => setStatus(msg));
    } finally {
      $('play').disabled = false;
    }
    if (state.arr.sound !== needs) return; // 받는 사이에 스타일이 바뀌었다
    if ((needs.comp === 'nylon' && !player._nylon) || (needs.bass === 'electric' && !player._ebass)) {
      setStatus('일부 악기 샘플을 받지 못해 비슷한 합성음으로 연주합니다.', true);
    } else if (/불러오는 중/.test($('status').textContent)) setStatus('');
    applyMutes();
    player.play(state.arr, fromBeat);
    setMode('jazz');
  }

  async function playOriginal() {
    if (!state.song) return;
    await ensureAudio();
    const song = state.song;
    const notes = song.original.map((n) => ({ part: 'original', pitch: n.pitch, start: n.start, dur: n.dur, vel: Math.min(0.75, 0.2 + n.vel * 0.35) }));
    const total = Math.max(...notes.map((n) => n.start + n.dur));
    player.muted = {};
    player.play({ bpm: song.bpm, total, notes }, 0);
    setMode('original');
  }

  function stop() {
    player.stop();
    setMode(null);
  }

  function setMode(mode) {
    state.mode = mode;
    $('play-icon').setAttribute('d', mode === 'jazz' ? 'M6 5h4.5v14H6zM13.5 5H18v14h-4.5z' : 'M7 4.5v15l13-7.5z');
    $('play').setAttribute('aria-label', mode === 'jazz' ? '정지' : '재즈 편곡 재생');
    $('original').setAttribute('aria-pressed', String(mode === 'original'));
    $('original').textContent = mode === 'original' ? '원곡 멈추기' : '원곡 듣기';
    if (!mode) {
      roll.follow(null);
      if (chart) chart.highlight(null);
      updateClock(null);
    }
  }

  player.onEnd = () => setMode(null);

  function applyMutes() {
    const muted = {};
    for (const cb of $('parts').querySelectorAll('input')) muted[cb.value] = !cb.checked;
    player.muted = muted;
    return muted;
  }

  function updateClock(beat) {
    const arr = state.arr;
    if (!arr) return;
    const totalSec = (arr.total * 60) / arr.bpm;
    const cur = beat == null ? 0 : (beat * 60) / arr.bpm;
    $('now-time').textContent = `${fmtTime(cur)} / ${fmtTime(totalSec)}`;
    if (beat == null) {
      $('now-chord').textContent = arr.chords[0] ? arr.chords[0].symbol : '—';
      return;
    }
    const c = arr.chords.filter((x) => x.start <= beat + 1e-6).pop();
    $('now-chord').textContent = c ? c.symbol : '—';
  }

  function tick() {
    if (state.mode === 'jazz') {
      const beat = player.position();
      roll.follow(beat);
      if (chart) chart.highlight(beat);
      updateClock(beat);
    }
    requestAnimationFrame(tick);
  }

  // ---------- 내보내기 ----------

  function exportMidi() {
    if (!state.arr) return;
    const bytes = JZ.exportMidi(state.arr, applyMutes());
    const blob = new Blob([bytes], { type: 'audio/midi' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${state.arr.name}_${state.arr.style}.mid`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setStatus(`${a.download}로 저장했습니다.`);
  }

  // ---------- 설정 ----------

  function syncOutputs() {
    $('swing-out').textContent = `${$('swing').value}%`;
    $('impro-out').textContent = `${$('impro').value}%`;
    $('tempo-out').textContent = `${$('tempo').value} BPM`;
  }

  function readOpts() {
    state.opts.swing = $('swing').value / 100;
    state.opts.impro = $('impro').value / 100;
    state.opts.tempo = Number($('tempo').value);
    for (const name of ['harmony', 'form', 'bass']) {
      const checked = document.querySelector(`input[name="${name}"]:checked`);
      if (checked) state.opts[name] = checked.value;
    }
  }

  for (const id of ['swing', 'impro', 'tempo']) {
    $(id).addEventListener('input', () => {
      syncOutputs();
      readOpts();
      regenerateSoon();
    });
  }
  for (const name of ['harmony', 'form', 'bass']) {
    for (const r of document.querySelectorAll(`input[name="${name}"]`)) {
      r.addEventListener('change', () => {
        readOpts();
        regenerate();
      });
    }
  }
  $('parts').addEventListener('change', applyMutes);
  $('show-original').addEventListener('change', (e) => {
    roll.showOriginal = e.target.checked;
    roll.draw();
  });

  $('play').addEventListener('click', () => (state.mode === 'jazz' ? stop() : playJazz(0)));
  $('original').addEventListener('click', () => (state.mode === 'original' ? stop() : playOriginal()));
  $('reroll').addEventListener('click', () => {
    state.seed += 1;
    regenerate();
    setStatus(`변주 ${state.seed}번을 만들었습니다.`);
  });
  $('export').addEventListener('click', exportMidi);

  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.target.closest('input, button, [role="button"]')) return;
    e.preventDefault();
    state.mode === 'jazz' ? stop() : playJazz(0);
  });

  // ---------- 파일 놓기 ----------

  const drop = $('drop');
  drop.addEventListener('click', (e) => {
    if (e.target.closest('#demo-list')) return;
    $('file').click();
  });
  drop.addEventListener('keydown', (e) => {
    if (e.target === drop && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      $('file').click();
    }
  });
  $('file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) loadFile(f);
    e.target.value = '';
  });
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('over');
  });
  window.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) drop.classList.remove('over');
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    const f = e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  for (const d of JZ.DEMOS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.id = d.id;
    b.textContent = d.name;
    b.addEventListener('click', () => {
      loadDemo(d.id);
      setStatus(`${d.name} 데모를 불러왔습니다. 재생 버튼을 누르세요.`);
    });
    $('demo-list').appendChild(b);
  }

  buildStylePicker();
  applyStyle('swing');
  loadDemo('twinkle');
  requestAnimationFrame(tick);

  window.MusicGen = { state, player };
})();
