// 화면 연결: 불러오기(MIDI·오디오), 작곡, 편곡 방식과 스타일, 재생, 악기 소리, 이퀄라이저, 저장.
(function () {
  const JZ = window.JZ;
  const $ = (id) => document.getElementById(id);
  // 보는 사람 브라우저에만 남기는 편의 설정 (악기 세트, 이퀄라이저, 마지막 작곡 설정)
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('musicgen.' + k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try { localStorage.setItem('musicgen.' + k, JSON.stringify(v)); } catch (e) { /* 저장 못 해도 동작은 그대로 */ }
    },
  };

  const state = {
    input: null,
    song: null,
    arr: null,
    seed: 1,
    source: null, // 'demo' | 'midi' | 'audio' | 'composed'
    audio: null, // 오디오로 들어온 곡의 원본 소리
    midi: null, // 편곡·분석과 분리한 원본 연주
    midiFile: null,
    preferOriginal: false,
    voices: JZ.defaultVoices(),
    voicesRevision: 0,
    composeOpts: null,
    playing: null, // 'arr' | 'original' | null
    mode: 'band',
    timeScale: 1,
    opts: { style: 'swing', genre: 'popballad', swing: 0.6, impro: 0.55, harmony: 'tension', form: 'solo', bass: 'auto', tempo: 120 },
  };
  const player = new JZ.Player();
  const mixer = JZ.createMixer($('mixer'), applyMutes);
  $('mix-reset').onclick = () => mixer.set(JZ.defaultMix(), state.arr);
  const roll = new JZ.Roll($('roll'), $('roll-canvas'), seek);
  const sheet = JZ.createSheet(seek);
  let chart = null, currentChord = null;
  let busy = null;
  let playRequest = 0;
  const pianoGenres = () => JZ.PIANO_GENRES || {};
  const styleField = () => ({ original: 'originalStyle', orchestra: 'orchestraStyle', band: 'style', piano: 'genre' })[state.mode];
  const styles = () => state.mode === 'piano' ? pianoGenres() : state.mode === 'band' ? JZ.STYLES : JZ.ENSEMBLE_STYLES;
  const activeStyle = () => state.opts[styleField()] || 'plain';
  const currentDef = () => styles()[activeStyle()];
  const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const safeName = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '_').trim() || 'musicgen';
  // 받침 유무에 따라 조사 고르기 (포근한 오후를, 노을빛 정류장을)
  const josa = (word, withF, withoutF) => {
    const c = String(word).trim().slice(-1).charCodeAt(0);
    if (c < 0xac00 || c > 0xd7a3) return withF + '(' + withoutF + ')';
    return (c - 0xac00) % 28 ? withF : withoutF;
  };

  // ---------- 상태 표시와 진행 창 ----------

  let statusTimer;
  function setStatus(text, isError) {
    clearTimeout(statusTimer);
    if (text) statusTimer = setTimeout(() => setStatus(''), isError ? 6500 : 3200);
    $('status').textContent = text;
    $('status').classList.toggle('error', !!isError);
  }

  const progress = {
    open(title, msg) {
      $('pg-title').textContent = title;
      $('pg-msg').textContent = msg;
      this.set(0);
      if (!$('progress-dialog').open) $('progress-dialog').showModal();
    },
    set(p, msg) {
      const pct = Math.max(0, Math.min(100, Math.round(p * 100)));
      $('pg-bar').style.width = pct + '%';
      $('pg-bar-wrap').setAttribute('aria-valuenow', String(pct));
      $('pg-pct').textContent = pct + '%';
      if (msg) $('pg-msg').textContent = msg;
    },
    close() {
      if ($('progress-dialog').open) $('progress-dialog').close();
    },
  };
  function cancelJob() {
    if (!busy) return;
    busy.abort();
    busy = null;
    progress.close();
    setStatus('작업을 취소했습니다.');
  }
  $('pg-cancel').addEventListener('click', cancelJob);
  $('progress-dialog').addEventListener('cancel', cancelJob);

  async function runJob(title, msg, work) {
    if (busy) return;
    stop();
    const job = new AbortController();
    busy = job;
    progress.open(title, msg);
    const update = (p, text) => { if (job === busy) progress.set(p, text); };
    try {
      await work(job.signal, update);
    } catch (e) {
      if (!job.signal.aborted) {
        console.error(e);
        setStatus(/[가-힣]/.test(e.message) ? e.message : '작업에 실패했습니다. 다시 시도해 주세요.', true);
      }
    } finally {
      if (job === busy) {
        busy = null;
        progress.close();
      }
    }
  }

  // ---------- 제목과 곡 정보 ----------

  function renderFacts() {
    const { song, arr } = state;
    const items = [];
    if (state.source === 'composed' && song.composed) items.push(['작곡', (JZ.COMPOSE_MOODS[song.composed.mood] || {}).name || '새 곡']);
    if (state.source === 'audio') items.push(['원본', '오디오에서 변환']);
    items.push(['조성', JZ.keyName(song.key)], ['박자', `${song.meter}/4`], ['원곡', `${song.bars}마디, ${song.bpm} BPM`]);
    const scale = state.timeScale === 2 ? ' (두 배 단위)' : state.timeScale === 0.5 ? ' (하프타임)' : '';
    items.push(['편곡', `${arr.bpm} BPM${scale}, ${fmtTime((arr.total * 60) / arr.bpm)}`]);
    $('facts').innerHTML = '';
    for (const [k, v] of items) {
      const d = document.createElement('div');
      d.innerHTML = '<dt></dt><dd></dd>';
      d.firstChild.textContent = k;
      d.lastChild.textContent = v;
      $('facts').appendChild(d);
    }
  }

  function setTitle(name) {
    $('song-title').textContent = name;
    document.title = `${name} — MusicGen`;
    $('mini-title').textContent = name;
    JZ.cover($('cover'), name);
    $('dock-cover').getContext('2d').drawImage($('cover'), 0, 0, 100, 100);
  }

  // ---------- 곡 불러오기 ----------

  function useSong(song, input, source, audio = null, savedMode = null) {
    stop();
    const mode = savedMode || (source === 'midi' ? 'original' : state.midi ? 'band' : state.mode);
    const changeMode = mode !== state.mode || source === 'midi' || savedMode;
    if (!savedMode && source === 'midi') state.opts.originalStyle = 'plain';
    if (state.midi || source === 'midi') mixer.set(JZ.defaultMix(), null);
    state.input = input;
    state.song = song;
    editor.reset();
    $('loop').checked = false;
    $('loop-start').value = 1;
    $('loop-end').value = 4;
    state.source = source;
    state.midi = source === 'midi' ? JZ.midiPerformance(input) : null;
    state.midiFile = null;
    state.preferOriginal = !!state.midi;
    state.voices = JZ.defaultVoices();
    showBeatTools();
    state.audio = audio;
    state.audioFile = null;
    state.seed = 1;
    if (source === 'composed') setComposer(state.composeOpts);
    else state.composeOpts = null;
    updateComposerAction();
    updateSourceExport();
    if (changeMode) setModeTab(mode, false);
    else if (mode === 'original' || mode === 'orchestra') buildStylePicker();
    fitTempo();
    syncOutputs();
    readOpts();
    setTitle(song.name);
    buildTrackPicker();
  }

  function loadInput(input, source) {
    const song = JZ.analyze(input);
    if (!song.melody.length) throw new Error('멜로디로 쓸 음을 찾지 못했습니다.');
    useSong(song, input, source, input.audio || null);
    regenerate();
  }

  async function loadFile(file) {
    if (busy) return;
    $('library').close();
    if (/\.musicgen$/i.test(file.name)) return openProject(file);
    if (JZ.AUDIO_EXT.test(file.name)) return loadAudio(file);
    if (!/\.(mid|midi)$/i.test(file.name)) {
      setStatus('MIDI, 오디오 또는 MusicGen 프로젝트(.musicgen)를 선택해 주세요.', true);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      loadInput(JZ.importMidi(bytes, file.name.replace(/\.(mid|midi)$/i, '')), 'midi');
      state.midiFile = file;
      markDemo(null);
      setStatus(`원본 MIDI ${state.input.tracks.length}개 트랙을 열었습니다. 사운드 → 악기 설정에서 트랙별로 소리를 바꿀 수 있습니다.`);
    } catch (e) {
      console.error(e);
      setStatus(e.message && /[가-힣]/.test(e.message) ? e.message : '이 파일은 MIDI로 읽을 수 없습니다. 다른 .mid 파일로 시도해 보세요.', true);
    }
  }

  function loadAudio(file) {
    const span = { decode: [0, 0.05], model: [0.05, 0.15], transcribe: [0.15, 0.95], beat: [0.95, 1] };
    const msg = { decode: '오디오를 읽는 중…', model: '변환 모델을 준비하는 중… (처음 한 번만)', transcribe: '음을 찾는 중…', beat: '템포와 박을 맞추는 중…' };
    return runJob('오디오를 MIDI로 바꾸는 중', '음을 찾고 있습니다.', async (signal, update) => {
      const input = await JZ.transcribeAudio(file, ({ stage, p }) => {
        const [a, b] = span[stage];
        update(a + (b - a) * p, msg[stage]);
      }, signal);
      signal.throwIfAborted();
      loadInput(input, 'audio');
      state.audioFile = file;
      markDemo(null);
      setStatus(`오디오를 MIDI로 바꿨습니다. 음표 ${input.notes.length}개, 템포는 ${input.bpm} BPM으로 추정했어요. '원곡 듣기'는 원본 오디오를, 저장 메뉴의 '바꾼 MIDI'는 변환 결과를 줍니다.`);
    });
  }

  function loadDemo(id) {
    loadInput(JZ.demoInput(id), 'demo');
    markDemo(id);
  }

  function markDemo(id) {
    for (const b of $('demo-list').children) b.setAttribute('aria-pressed', String(b.dataset.id === id));
  }

  function updateSourceExport() {
    $('project-hint').textContent = state.source === 'audio' ? '.musicgen, 원본 녹음 포함'
      : state.midi ? '.musicgen, 원본 MIDI와 악기 설정' : '.musicgen, 곡과 편집 설정';
    const show = state.source === 'audio' || state.source === 'composed';
    $('export-source').hidden = !show;
    $('export-source-label').textContent = state.source === 'audio' ? '오디오를 바꾼 MIDI' : '작곡한 곡을 MIDI로';
    $('export-source-sub').textContent = state.source === 'audio' ? '.mid, 편곡 전 변환 결과' : '.mid, 멜로디와 코드';
  }

  // ---------- 작곡 ----------

  const KEY_NAMES = ['C', 'C#/Db', 'D', 'Eb', 'E', 'F', 'F#/Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  function buildComposer() {
    const list = $('mood-list');
    Object.entries(JZ.COMPOSE_MOODS).forEach(([key, m], i) => {
      const l = document.createElement('label');
      l.innerHTML = '<input type="radio" name="c-mood">'
        + `<svg class="icon mood-${key}" aria-hidden="true"><use href="#mood-${key}"/></svg><b></b><span></span>`;
      const input = l.querySelector('input');
      input.value = key;
      input.defaultChecked = i === 0;
      l.querySelector('b').textContent = m.name;
      l.querySelector('span').textContent = m.blurb || '';
      list.appendChild(l);
    });
    KEY_NAMES.forEach((n, pc) => $('c-key').appendChild(new Option(n, String(pc))));
    setComposer(store.get('compose', null));
  }

  function setComposer(opts) {
    const form = $('compose-form');
    form.reset();
    if (!opts) return;
    if (Number.isInteger(opts.tonic) && KEY_NAMES[opts.tonic]) $('c-key').value = String(opts.tonic);
    for (const key of ['mood', 'mode', 'meter', 'bars']) {
      if (opts[key] != null) form.elements['c-' + key].value = String(opts[key]);
    }
  }

  function readComposer() {
    const val = name => $('compose-form').elements[name].value;
    const key = $('c-key').value;
    const mode = val('c-mode');
    return {
      mood: val('c-mood'),
      tonic: key === 'auto' ? null : Number(key),
      mode: mode === 'auto' ? null : mode,
      meter: Number(val('c-meter')),
      bars: Number(val('c-bars')),
      tempo: null,
    };
  }

  function updateComposerAction() {
    const last = state.composeOpts;
    const same = last && Object.entries(readComposer()).every(([key, value]) => value === (last[key] ?? null));
    $('c-go').querySelector('span').textContent = same ? '같은 설정으로 다시 작곡' : '새 곡 작곡하기';
    $('c-restore').hidden = !last || same;
  }

  function composeSong(opts) {
    const seed = Math.floor(Math.random() * 1e9);
    const song = JZ.compose({ ...opts, seed });
    state.composeOpts = opts;
    store.set('compose', opts);
    useSong(song, null, 'composed');
    regenerate();
    markDemo(null);
    setStatus(`‘${song.name}’${josa(song.name, '을', '를')} 작곡했습니다. ${JZ.keyName(song.key)} · ${song.bars}마디`);
  }

  $('c-restore').onclick = () => {
    setComposer(state.composeOpts);
    updateComposerAction();
    $('c-go').focus();
  };
  $('compose-form').addEventListener('change', updateComposerAction);
  $('compose-form').addEventListener('submit', (e) => {
    e.preventDefault();
    composeSong(readComposer());
  });

  // ---------- 멜로디 트랙 ----------

  const trackLabel = (id) => {
    const t = ((state.input && state.input.tracks) || [])[id] || {};
    const name = t.name && t.name !== t.instrument ? t.name : '';
    return `${id + 1}번 ${[name, t.instrument].filter(Boolean).join(' / ') || '트랙'}`;
  };

  function describeMelody() {
    const ids = state.song.melodyTracks || [];
    if (!ids.length) return '하나뿐인 트랙';
    const [main, ...rest] = ids;
    return rest.length ? `${trackLabel(main)} (빈 구간은 ${rest.map((id) => trackLabel(id).split(' ')[0]).join('·')} 트랙으로 보완)` : trackLabel(main);
  }

  function buildTrackPicker() {
    const ranking = state.song.trackRanking || [];
    const sel = $('melody-track');
    $('melody-pick').hidden = ranking.length < 2;
    sel.innerHTML = '';
    sel.appendChild(new Option('자동 (추천)', 'auto'));
    for (const t of ranking) sel.appendChild(new Option(`${trackLabel(t.id)}, ${t.count}음`, String(t.id)));
    sel.value = state.song.selectedTrack || 'auto';
    $('melody-hint').textContent = state.song.edited
      ? '트랙을 바꾸면 원곡부터 다시 분석합니다. 편집 메뉴에서 실행 취소할 수 있습니다.'
      : `지금: ${describeMelody()}`;
  }

  $('melody-track').addEventListener('change', (e) => {
    const v = e.target.value;
    stop();
    const song = JZ.analyze(JZ.retimeAudio(state.input, state.song.grid), { melodyTrack: v === 'auto' ? undefined : Number(v) });
    if (!state.song.edited) song.overrides = state.song.overrides;
    song.selectedTrack = v;
    song.grid = state.song.grid;
    editor.change(song);
    setStatus(`멜로디를 ${v === 'auto' ? '자동 선택' : trackLabel(Number(v))}(으)로 바꿨습니다.`);
  });

  function showBeatTools() {
    $('beat-tools').hidden = state.source !== 'audio';
    if (state.source !== 'audio') return;
    const grid = state.song.grid;
    $('audio-bpm').value = grid?.bpm ?? state.input.bpm;
    $('audio-offset').value = grid?.offset ?? Math.round((state.input.origin || 0) * 1000);
    $('audio-meter').value = state.song.meter;
  }
  $('analyze-again').onclick = () => {
    const grid = { bpm: +$('audio-bpm').value, offset: +$('audio-offset').value, meter: +$('audio-meter').value };
    const selectedTrack = $('melody-track').value;
    try {
      const song = JZ.analyze(JZ.retimeAudio(state.input, grid), {
        melodyTrack: selectedTrack === 'auto' ? undefined : +selectedTrack,
      });
      editor.change({ ...song, selectedTrack, grid });
    } catch (e) { setStatus(e.message, true); }
  };

  // ---------- 편곡 방식과 스타일 ----------

  function setModeTab(mode, refresh = true) {
    if (mode === 'piano' && !JZ.arrangePiano) return;
    state.mode = mode;
    if (mode !== 'piano' && !$('piano-practice').hidden) $('to-settings').click();
    $('to-practice').hidden = $('export-score').hidden = mode !== 'piano';
    $('voice-mode').value = mode;
    document.body.dataset.mode = mode;
    for (const t of document.querySelectorAll('.mode-tabs button')) t.setAttribute('aria-pressed', String(t.dataset.mode === mode));
    $('styles-legend').textContent = mode === 'piano' ? '피아노 장르' : '연주 스타일';
    $('form-solo-label').textContent = mode === 'piano' ? '테마 + 변주' : '테마 + 솔로';
    for (const el of document.querySelectorAll('[data-band]')) el.textContent = mode === 'piano' ? el.dataset.piano : el.dataset.band;
    buildStylePicker();
    applyLook(refresh);
  }

  function chooseMode(mode) {
    if (mode !== state.mode) setModeTab(mode);
    selectTarget('arr');
    setStatus(JZ.MODES[mode] + ' 편곡을 선택했습니다.');
  }

  const modes = [...document.querySelectorAll('.mode-tabs button')].filter(t => t.dataset.mode !== 'piano' || JZ.arrangePiano);
  for (const [index, t] of modes.entries()) {
    const mode = t.dataset.mode;
    $('voice-mode').add(new Option(JZ.MODES[mode], mode));
    t.onclick = () => chooseMode(mode);
    t.onkeydown = e => {
      const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: modes.length - 1 }[e.key];
      if (next == null) return;
      e.preventDefault();
      const button = modes[(next + modes.length) % modes.length];
      button.focus();
      button.click();
    };
  }
  $('voice-mode').onchange = e => chooseMode(e.target.value);
  $('ensemble-edit').onclick = () => {
    selectTarget('arr');
    $('to-sound').click();
    $('to-voices').click();
    $('voice-mode').focus();
  };

  function describeEnsemble() {
    const { arr, mode, midi } = state;
    const count = arr.tracks?.filter(t => t.count).length ?? (arr.piano ? 2 : 4);
    const added = arr.tracks?.filter(t => t.count && t.source == null).map(t => t.name);
    let detail;
    if (mode === 'piano') detail = '선율과 반주를 피아노 양손으로 연주합니다.';
    else if (mode === 'original') detail = midi ? '원곡의 채널과 파트별 악기 변경을 유지합니다.' : '원곡의 선율과 반주를 유지합니다.';
    else if (midi && mode === 'band') {
      const players = added.length ? '원곡에 ' + added.join('·') + ' 파트를 더해' : '원곡 악기로';
      detail = players + ' 처음부터 끝까지 ' + currentDef().name + ' 리듬을 연주합니다.';
    } else if (midi) detail = added.length ? '원곡에 ' + added.join('·') + ' 파트를 더합니다.'
      : '빈 MIDI 채널이 없어 원곡 파트만 연주합니다.';
    else detail = mode === 'orchestra' ? '바이올린 선율에 현악 합주, 첼로, 플루트, 호른과 하프가 어우러집니다.'
      : '멜로디와 컴핑에 베이스와 드럼이 리듬을 더합니다.';
    $('ensemble-help').textContent = count + '개 파트 · ' + detail;
  }

  function buildStylePicker() {
    const defs = styles(), cur = activeStyle();
    const feel = {
      swing: '가볍게 튕기는 8분음표', ballad: '느긋하고 부드러운 선율', rnb: '16분음표와 당김음',
      lofi: '느슨한 16분 스윙', funk: '짧고 또렷한 16분음표', reggae: '엇박을 살리는 리듬',
    };
    const list = $('style-list');
    list.innerHTML = '';
    for (const [key, S] of Object.entries(defs)) {
      const label = document.createElement('label');
      label.innerHTML = '<input type="radio" name="style"><span class="st-name"></span>'
        + `<span class="st-swatch" aria-hidden="true"><i style="background:${S.palette.sleeve}"></i><i style="background:${S.palette.accent}"></i></span>`
        + '<span class="st-blurb"></span><span class="st-tempo"></span>';
      const input = label.querySelector('input');
      input.value = key;
      input.checked = key === cur;
      label.querySelector('.st-name').textContent = S.name;
      const fixed = state.mode !== 'piano' && (state.midi || state.mode !== 'band');
      label.querySelector('.st-blurb').textContent = fixed && feel[key] || S.blurb;
      label.querySelector('.st-tempo').textContent = key === 'plain' ? state.song.bpm + ' BPM' : `${S.tempo[0]}–${S.tempo[1]} BPM`;
      input.addEventListener('change', () => {
        state.opts[styleField()] = key;
        applyLook();
        setStatus(`${S.name}${state.mode === 'piano' ? ' 피아노 솔로' : ' 스타일'}로 바꿨습니다.`);
      });
      list.appendChild(label);
    }
  }

  // 스타일을 바꾸면 화면 색, 템포·스윙·화성·구성 기본값이 그 스타일에 맞게 바뀐다
  function applyLook(refresh = true) {
    const S = currentDef();
    if (!S) return;
    $('swing').value = Math.round((S.swing || 0) * 100);
    $('swing-hint').textContent = S.feel === 0.25 ? '16분음표 뒷박을 얼마나 늦춰 끈적하게 할지' : '8분음표 뒷박을 얼마나 늦춰 튕길지';
    $('swing').title = $('swing-hint').textContent;
    $('impro').title = $('impro-hint').textContent;
    if (state.song) fitTempo();
    for (const name of ['harmony', 'form']) {
      const r = document.querySelector(`input[name="${name}"][value="${S[name]}"]`);
      if (r) r.checked = true;
    }
    // 워킹·투필 선택은 밴드 스윙에서만 의미가 있다
    $('bass').hidden = state.mode !== 'band' || S.bass !== 'jazz';
    syncOutputs();
    readOpts();
    roll.setPalette();
    eqUI.invalidate();
    if (refresh) regenerate();
  }

  // 원곡 템포를 스타일에 맞춘다 (필요하면 박 단위를 2배·절반으로 바꿔 실제 빠르기는 유지)
  function fitTempo() {
    const fit = JZ.fitTempo(state.song.bpm, currentDef());
    state.timeScale = fit.factor;
    $('tempo').value = fit.tempo;
  }

  // ---------- 편곡 ----------

  const editor = JZ.createEditor(() => state.song, song => {
    const changedTempo = state.song.bpm !== song.bpm;
    state.song = song;
    showBeatTools();
    if (changedTempo) { fitTempo(); syncOutputs(); readOpts(); }
    buildTrackPicker();
    regenerate();
    selectTarget('arr');
    setStatus('수정한 곡을 편곡에 반영했습니다.');
  });

  function loopRange() {
    const { meter, total, score } = state.arr;
    const count = Math.ceil(score.total / meter);
    const bound = (id, min) => {
      const el = $(id);
      el.max = count;
      el.value = Math.max(min, Math.min(count, Math.round(Number(el.value) || min)));
      return Number(el.value);
    };
    const start = bound('loop-start', 1);
    const end = bound('loop-end', start);
    $('repeat').setAttribute('aria-pressed', $('loop').checked);
    for (const b of document.querySelectorAll('[data-loop]')) b.setAttribute('aria-pressed', $('loop').checked);
    return {
      from: JZ.notation.startBeat(state.arr, start - 1),
      to: end === count ? total : JZ.notation.startBeat(state.arr, end),
    };
  }
  for (const b of [$('repeat'), ...document.querySelectorAll('[data-loop]')]) {
    b.onclick = () => {
      loopRange();
      $('loop-dialog').showModal();
    };
  }
  $('loop-all').onclick = () => {
    $('loop-start').value = 1;
    $('loop-end').value = $('loop-end').max;
    $('loop').checked = true;
  };
  $('loop-done').onclick = () => $('loop-dialog').close();
  $('loop-dialog').onclose = () => {
    loopRange();
    if (state.playing === 'arr') playArr(player.position());
  };
  function seek(beat) {
    $('loop').checked = false;
    loopRange();
    playArr(beat);
  }

  const barStart = (beat) => Math.floor(Math.min(beat, state.arr.total - 1) / state.arr.meter) * state.arr.meter;

  function regenerate(resume = true) {
    clearTimeout(regenTimer);
    regenTimer = null;
    if (!state.song) return;
    const resumeAt = resume && state.playing === 'arr' ? player.position() : null;
    const song = JZ.rescale(state.song, state.timeScale);
    const o = { ...state.opts, mode: state.mode, seed: state.seed };
    if (state.mode !== 'piano') o.style = activeStyle();
    state.arr = state.mode === 'piano' ? JZ.arrangePiano(song, o) : JZ.arrange(song, o);
    syncVoices();
    mixer.draw(state.arr);
    applyMutes();
    describeEnsemble();
    loopRange();
    currentChord = JZ.ARR.makeChordAt(state.arr.chords);
    roll.setData(state.arr, song);
    chart = null;
    renderFacts();
    if (paused?.mode === 'arr') paused.position = Math.min(paused.position, state.arr.total - 0.01);
    renderTrack();
    updateTransport();
    refreshView(document.body.dataset.view);
    if (resumeAt != null) playArr(barStart(resumeAt));
  }

  let regenTimer = null;
  function regenerateSoon() {
    clearTimeout(regenTimer);
    regenTimer = setTimeout(regenerate, 220);
  }

  // ---------- 재생 ----------

  async function preparePlayback(arr) {
    const request = ++playRequest;
    $('play').disabled = true;
    try {
      await player.init();
      if (request !== playRequest) return false;
      // 불러오는 동안 세트를 바꿨다면 새 세트의 샘플까지 준비한다.
      let key, missing;
      do {
        key = state.voicesRevision;
        missing = arr ? await player.prepare(arr, msg => {
          if (request === playRequest) setStatus(msg);
        }) : [];
        if (request !== playRequest) return false;
      } while (key !== state.voicesRevision);
      if (missing.length) setStatus(`${missing.join(', ')} 샘플 일부를 불러오지 못했습니다. 가능한 소리로 연주합니다.`, true);
      else if (/불러오는 중/.test($('status').textContent)) setStatus('');
      return true;
    } catch (err) {
      if (request === playRequest) setStatus('오디오를 준비하지 못했습니다. 다시 재생해 주세요.', true);
      return false;
    } finally {
      if (request === playRequest) $('play').disabled = false;
    }
  }

  async function playArr(fromBeat = 0) {
    if (!state.arr || busy) return;
    if (regenTimer) regenerate(false);
    const arr = state.arr;
    if (!await preparePlayback(arr) || state.arr !== arr) return;
    applyMutes();
    const range = $('loop').checked ? loopRange() : null;
    const offset = range && fromBeat >= range.from && fromBeat < range.to ? fromBeat - range.from : 0;
    player.play(arr, range ? range.from : fromBeat, range?.to, offset);
    setPlaying('arr');
  }

  async function playOriginal(from = 0) {
    if (!state.song || busy) return;
    if (state.source === 'audio' && state.audio) {
      if (!await preparePlayback(null)) return;
      player.playAudio(state.audio, from);
    } else if (state.midi) {
      const source = state.midi;
      if (!await preparePlayback(source) || source !== state.midi) return;
      player.play(source, from);
    } else {
      const song = state.song;
      const notes = song.original.map(n => ({
        part: 'original', pitch: n.pitch, start: n.start, dur: n.dur, vel: Math.min(0.85, 0.12 + n.vel * 0.75),
      }));
      const original = { bpm: song.bpm, total: JZ.endOf(notes), notes, sound: { lead: 'piano' } };
      if (!await preparePlayback(original) || state.song !== song) return;
      player.play(original, from);
    }
    setPlaying('original');
  }

  let paused = null;
  const originalMode = () => (state.playing || paused?.mode || (state.preferOriginal ? 'original' : 'arr')) === 'original';
  const midiMode = () => !!state.midi && originalMode();
  const secondsPerBeat = () => originalMode() ? (state.audio || state.midi ? 1 : 60 / state.song.bpm) : 60 / state.arr.bpm;
  const position = () => state.playing ? player.position() : paused?.position ?? 0;
  let duration = 0;
  const timeline = JZ.createTimeline(fmtTime, jumpTo);

  function jumpTo(seconds) {
    const original = originalMode();
    const next = Math.min(Math.max(0, duration - 0.02), Math.max(0, seconds)) / secondsPerBeat();
    if (!original) {
      $('loop').checked = false;
      loopRange();
    }
    if (state.playing) {
      if (original) playOriginal(next);
      else playArr(next);
    } else {
      paused = { mode: original ? 'original' : 'arr', position: next };
      updateClock();
    }
  }

  function togglePlay() {
    if (state.playing) {
      const at = { mode: state.playing, position: player.position() };
      if (at.position * secondsPerBeat() >= duration) stop();
      else stop(at);
    } else if (originalMode()) playOriginal(position());
    else playArr(position());
  }

  function stop(at = null) {
    playRequest++;
    $('play').disabled = false;
    player.stop();
    setPlaying(null, at);
  }

  function setPlaying(mode, at = null) {
    const before = originalMode();
    if (state.midi && (mode || at)) state.preferOriginal = (mode || at.mode) === 'original';
    state.playing = mode;
    paused = at;
    updateTransport();
    if (before !== originalMode()) {
      renderTrack();
      if (document.body.dataset.view === 'sound') drawSound();
    }
    updateClock();
  }

  function updateTransport() {
    const mode = state.playing;
    document.body.classList.toggle('playing', !!mode);
    $('play-icon').setAttribute('d', mode ? 'M6 5h4.5v14H6zM13.5 5H18v14h-4.5z' : 'M7 4.5v15l13-7.5z');
    $('play').setAttribute('aria-label', mode ? '일시 정지' : originalMode() ? '원곡 재생' : '편곡 재생');
    $('original').setAttribute('aria-pressed', originalMode());
    $('original').textContent = originalMode() ? '편곡 듣기' : state.midi ? '원본 MIDI 듣기' : '원곡 듣기';
  }

  player.onEnd = () => setPlaying(null);

  function applyMutes() {
    const muted = mixer.muted();
    player.setMix(mixer.value, muted);
    return muted;
  }

  function renderTrack() {
    const { arr, song } = state;
    const original = originalMode();
    const bpm = original ? song.bpm : arr.bpm;
    const type = original ? (state.midi ? '원본 MIDI  ·  ' + state.input.tracks.length + '개 트랙' : '원곡')
      : JZ.MODES[state.mode] + '  ·  ' + currentDef().name;
    $('mini-info').textContent = $('brand').textContent = type;
    $('track-info').textContent = [JZ.keyName(song.key), arr.meter + '/4', bpm + ' BPM'].join('   ·   ');
    duration = original ? (state.audio?.duration || state.midi?.total || JZ.endOf(song.original) * 60 / bpm) : arr.total * 60 / bpm;
    timeline.set(duration, original ? state.midi?.notes || song.original : arr.notes, original && state.audio);
  }

  function refreshView(view) {
    if (!state.arr) return;
    if (view === 'roll') roll.resize();
    if (view === 'score') {
      $('score-tools').hidden = $('view-sheet').hidden;
      if (!$('view-sheet').hidden) sheet.show(state.arr);
      else if (!chart) chart = JZ.renderChart($('chart'), state.arr, seek);
    }
    if (view === 'edit') editor.draw();
    if (view === 'sound') drawSound();
    updateClock();
  }

  function updateClock() {
    if (!state.arr) return;
    const at = position();
    const beat = originalMode() || (!state.playing && !paused) ? null : Math.min(state.arr.total, at);
    timeline.update(Math.min(duration, at * secondsPerBeat()));
    if (document.body.dataset.view === 'roll') roll.follow(beat);
    if (document.body.dataset.view === 'score') {
      if ($('view-sheet').hidden) chart?.highlight(beat);
      else sheet.highlight(beat);
      const symbol = originalMode() ? '원곡 재생' : currentChord(beat || 0)?.symbol || '—';
      if ($('now-chord').textContent !== symbol) $('now-chord').textContent = symbol;
    }
  }

  function tick() {
    if (state.playing) updateClock();
    requestAnimationFrame(tick);
  }

  // ---------- 악기 소리 ----------

  function buildSoundSets() {
    const list = $('set-list');
    for (const [key, S] of Object.entries(JZ.SOUND_SETS)) {
      const label = document.createElement('label');
      label.className = 'set-card';
      label.innerHTML = '<input type="radio" name="soundset"><b></b><span></span><small></small>';
      const input = label.querySelector('input');
      input.value = key;
      label.querySelector('b').textContent = S.name;
      label.querySelector('span').textContent = S.blurb;
      label.querySelector('small').textContent = S.size;
      input.addEventListener('change', () => selectSoundSet(key, true));
      list.appendChild(label);
    }
  }

  function syncVoices() {
    state.voicesRevision++;
    if (state.arr.ensemble) JZ.syncEnsemble(state.arr, state.voices);
    else state.arr.voices = state.voices[state.mode];
    if (state.midi) {
      state.midi.voices = state.voices.source;
      state.midi.setKey = state.voices.sourceSet;
    }
  }

  function drawSound() {
    const source = midiMode();
    const key = source ? state.voices.sourceSet : state.arr.setKey || player.setKey;
    $('sound-target').hidden = !state.midi;
    $('sound-original').setAttribute('aria-pressed', source);
    $('sound-arranged').setAttribute('aria-pressed', !source);
    $('mix-source-hint').hidden = !source;
    if (!$('view-voices').hidden) JZ.drawInstruments(state, source, key, voicesChanged);
    if (!$('view-sets').hidden) {
      $('set-help').textContent = (source ? '원본 MIDI' : '편곡') + '의 기본 가상악기를 선택하세요. 악기 설정에서 따로 지정한 가상악기는 유지됩니다.';
      for (const r of document.querySelectorAll('input[name="soundset"]')) r.checked = r.value === key;
    }
    if (!$('view-eq').hidden) eqUI.resize();
  }

  function voicesChanged(message) {
    syncVoices();
    drawSound();
    if (message) setStatus(message);
    if (state.playing === 'arr') playArr(position());
    else if (state.playing === 'original' && !state.audio) playOriginal(position());
  }

  function selectSoundSet(key, announce) {
    if (announce && midiMode()) state.voices.sourceSet = key;
    else if (announce && state.midi && state.arr.ensemble) state.voices.ensembleSet = key;
    else {
      player.setSoundSet(key);
      store.set('soundset', key);
    }
    if (announce) voicesChanged(JZ.SOUND_SETS[key].name + ' 소리로 바꿨습니다.');
  }

  function selectTarget(mode) {
    if (!state.midi || (mode === 'original') === originalMode()) return;
    const resume = state.playing;
    stop({ mode, position: 0 });
    if (resume) togglePlay();
  }
  $('sound-original').onclick = () => selectTarget('original');
  $('sound-arranged').onclick = () => selectTarget('arr');

  // ---------- 이퀄라이저 ----------

  const eqUI = new JZ.EqualizerUI($('eq-canvas'), {
    getAnalyser: () => player.analyser(),
    isPlaying: () => !!state.playing,
    readout: $('eq-readout'),
    onChange: (eq) => {
      player.setEQ(eq);
      store.set('eq', eq);
      $('eq-preset').value = presetOf(eq);
    },
  });

  function presetOf(eq) {
    for (const [key, p] of Object.entries(JZ.EQ_PRESETS)) {
      const same = eq.bands.every((b, i) => Math.abs(b.gain - p.gains[i]) < 0.01 && b.freq === JZ.EQ_DEFAULT_BANDS[i].freq && b.q === JZ.EQ_DEFAULT_BANDS[i].q);
      if (same) return key;
    }
    return 'custom';
  }

  function setEQ(eq) {
    eqUI.set(eq);
    player.setEQ(eq);
    store.set('eq', eq);
    $('eq-preset').value = presetOf(eq);
    $('eq-on').checked = !eq.bypass;
  }

  function presetEQ(key) {
    const p = JZ.EQ_PRESETS[key];
    return { bands: JZ.EQ_DEFAULT_BANDS.map((b, i) => ({ ...b, gain: p.gains[i] })), bypass: !$('eq-on').checked };
  }

  function buildEQ() {
    for (const [key, p] of Object.entries(JZ.EQ_PRESETS)) $('eq-preset').appendChild(new Option(p.name, key));
    const custom = new Option('직접 조절', 'custom');
    custom.disabled = true;
    $('eq-preset').appendChild(custom);
    const saved = store.get('eq', null);
    const valid = saved && Array.isArray(saved.bands) && saved.bands.length === JZ.EQ_DEFAULT_BANDS.length;
    setEQ(valid ? { bands: saved.bands.map((b, i) => ({ ...JZ.EQ_DEFAULT_BANDS[i], ...b, label: JZ.EQ_DEFAULT_BANDS[i].label })), bypass: !!saved.bypass } : presetEQ('flat'));
    $('eq-preset').addEventListener('change', (e) => {
      setEQ(presetEQ(e.target.value));
      setStatus(`이퀄라이저를 '${JZ.EQ_PRESETS[e.target.value].name}'(으)로 맞췄습니다.`);
    });
    $('eq-on').addEventListener('change', (e) => setEQ({ ...eqUI.eq, bypass: !e.target.checked }));
    $('eq-reset').addEventListener('click', () => setEQ(presetEQ('flat')));
  }

  // ---------- 저장 ----------

  function openProject(file) {
    return runJob('프로젝트 열기', '곡과 편집 설정을 복원합니다.', async (signal) => {
      const data = await JZ.readProject(file);
      signal.throwIfAborted();
      state.song = null;
      state.opts = { ...data.opts };
      state.composeOpts = data.composeOpts;
      useSong(data.song, data.input, data.source, data.audio, data.mode);
      state.audioFile = data.audioFile;
      state.midiFile = data.midiFile;
      state.voices = data.voices;
      state.preferOriginal = !!state.midi && !!data.original;
      state.seed = data.seed;
      state.song.selectedTrack = data.track;
      $('melody-track').value = data.track;
      for (const id of ['swing', 'impro', 'tempo']) {
        $(id).value = data.opts[id] * (id === 'tempo' ? 1 : 100);
      }
      for (const id of ['harmony', 'form', 'bass']) {
        for (const r of $(id).querySelectorAll('input')) r.checked = r.value === data.opts[id];
      }
      for (const [key, value] of Object.entries(expression)) {
        $(key).value = (data.opts[key] ?? value) * 100;
      }
      $('difficulty').value = data.opts.difficulty || 'advanced';
      $('hand-span').value = data.opts.handSpan || 0;
      $('pedal').checked = !!data.opts.pedal;
      $('loop').checked = data.loop.on;
      $('loop-start').value = data.loop.from;
      $('loop-end').value = data.loop.to;
      roll.showOriginal = $('show-original').checked = data.outline;
      mixer.set(data.mix, null);
      selectSoundSet(data.setKey, false);
      setEQ(data.eq);
      markDemo(null);
      syncOutputs();
      readOpts();
      regenerate();
      setStatus('프로젝트를 열었습니다.');
    });
  }

  function fileBase() {
    return safeName(`${state.arr.name}_${JZ.MODES[state.mode]}_${currentDef().name}`);
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function renderAudio(kind) {
    const source = midiMode();
    const music = source ? state.midi : state.arr;
    const name = (source ? safeName(music.name) + '_원본' : fileBase()) + '.' + kind;
    const setName = JZ.SOUND_SETS[music.setKey || player.setKey].name;
    return runJob(`${kind.toUpperCase()}로 저장하는 중`, `${setName} 소리와 이퀄라이저로 곡 전체를 만듭니다.`, async (signal, update) => {
      const blob = await JZ.renderFile(music, {
        kind, signal, setKey: player.setKey, eq: player.eq, mix: mixer.value, muted: source ? {} : applyMutes(),
        buffers: player.bankMaps,
        onStatus: msg => update(0, msg), onProgress: update,
      });
      signal.throwIfAborted();
      download(blob, name);
      setStatus(`${name}로 저장했습니다 (${(blob.size / 1048576).toFixed(1)}MB).`);
    });
  }

  async function doExport(kind) {
    closeMenu();
    if (!state.arr) return;
    if (regenTimer) regenerate();
    if (kind === 'project') {
      const snapshot = {
        source: state.source, mode: state.mode, opts: state.opts, seed: state.seed,
        input: state.midiFile ? { name: state.input.name } : state.input ? { ...state.input, audio: undefined } : null,
        voices: state.voices, original: midiMode(),
        song: state.source === 'composed' || state.song.edited ? state.song : undefined,
        composeOpts: state.source === 'composed' ? state.composeOpts : null,
        grid: state.song.grid, overrides: state.song.overrides, track: $('melody-track').value,
        setKey: player.setKey, eq: player.eq, mix: mixer.value,
        loop: { on: $('loop').checked, from: +$('loop-start').value, to: +$('loop-end').value },
        outline: $('show-original').checked,
      };
      download(JZ.packProject(snapshot, state.midiFile || state.audioFile), safeName(state.song.name) + '.musicgen');
      setStatus('프로젝트를 저장했습니다. 파일을 놓으면 이어서 작업할 수 있어요.');
    } else if (kind === 'score') {
      const name = fileBase() + '.musicxml';
      download(new Blob([JZ.exportMusicXML(state.arr, applyMutes())], { type: 'application/vnd.recordare.musicxml+xml' }), name);
      setStatus(`${name} 악보를 저장했습니다. 16분음표 단위로 정리한 악보입니다.`);
    } else if (kind === 'midi' && midiMode()) {
      const { input, midiFile, voices } = state;
      const name = safeName(input.name) + '_원본.mid';
      try {
        const bytes = midiFile
          ? JZ.exportSourceMidi(new Uint8Array(await midiFile.arrayBuffer()), input.tracks, voices.source)
          : JZ.exportSongMidi(state.song, input.tracks.map((t, i) => ({ ...t, program: voices.source[i]?.program ?? t.program })));
        download(new Blob([bytes], { type: 'audio/midi' }), name);
        setStatus(name + '로 저장했습니다.');
      } catch {
        setStatus('원본 MIDI를 저장하지 못했습니다.', true);
      }
    } else if (kind === 'midi') {
      const name = `${fileBase()}.mid`;
      download(new Blob([JZ.exportMidi(state.arr, applyMutes())], { type: 'audio/midi' }), name);
      setStatus(`${name}로 저장했습니다.`);
    } else if (kind === 'source') {
      const name = safeName(`${state.song.name}${state.source === 'audio' ? '_변환' : ''}`) + '.mid';
      download(new Blob([JZ.exportSongMidi(state.song, state.input && state.input.tracks)], { type: 'audio/midi' }), name);
      setStatus(`${name}로 저장했습니다.`);
    } else renderAudio(kind);
  }

  const menu = $('export-menu');
  const menuItems = () => [...menu.querySelectorAll('[role="menuitem"]')].filter((b) => !b.hidden);
  function openMenu() {
    for (const kind of ['midi', 'wav', 'mp3']) {
      const title = menu.querySelector('[data-export="' + kind + '"] b');
      title.textContent = (midiMode() ? '원본을 ' : '편곡을 ') + kind.toUpperCase() + '로';
    }
    $('export-score').hidden = midiMode() || state.mode !== 'piano';
    menu.hidden = false;
    $('export').setAttribute('aria-expanded', 'true');
    menuItems()[0].focus();
  }
  function closeMenu() {
    if (menu.hidden) return;
    menu.hidden = true;
    $('export').setAttribute('aria-expanded', 'false');
  }
  $('export').addEventListener('click', (e) => {
    e.stopPropagation();
    menu.hidden ? openMenu() : closeMenu();
  });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-export]');
    if (b) doExport(b.dataset.export);
  });
  menu.addEventListener('keydown', (e) => {
    const items = menuItems();
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    } else if (e.key === 'Escape') {
      closeMenu();
      $('export').focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu-wrap')) closeMenu();
  });

  // ---------- 설정 ----------

  const expression = { preserve: 0, rhythm: 0, humanize: 1, density: 1 };

  function syncOutputs() {
    for (const key of Object.keys(expression)) $(key + '-out').textContent = $(key).value + '%';
    $('swing-out').textContent = `${$('swing').value}%`;
    $('impro-out').textContent = `${$('impro').value}%`;
    $('tempo-out').textContent = `${$('tempo').value} BPM`;
  }

  function readOpts() {
    for (const key of Object.keys(expression)) state.opts[key] = $(key).value / 100;
    state.opts.difficulty = $('difficulty').value;
    state.opts.handSpan = Number($('hand-span').value);
    state.opts.pedal = $('pedal').checked;
    state.opts.swing = $('swing').value / 100;
    state.opts.impro = $('impro').value / 100;
    state.opts.tempo = Number($('tempo').value);
    for (const name of ['harmony', 'form', 'bass']) {
      const checked = document.querySelector(`input[name="${name}"]:checked`);
      if (checked) state.opts[name] = checked.value;
    }
  }

  for (const id of ['swing', 'impro', 'tempo', ...Object.keys(expression)]) {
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
  $('piano-practice').addEventListener('change', () => {
    readOpts();
    regenerate();
  });
  // 편곡을 변경한 뒤 재생·저장은 방금 편집한 버전을 가리킨다.
  $('view-arrange').addEventListener('change', () => selectTarget('arr'));
  $('view-arrange').addEventListener('input', e => {
    if (e.target.type === 'range') selectTarget('arr');
  });
  $('show-original').addEventListener('change', (e) => {
    roll.showOriginal = e.target.checked;
    roll.draw();
  });

  $('play').onclick = togglePlay;
  $('stop').onclick = () => stop();
  $('original').onclick = () => originalMode() ? playArr() : playOriginal();
  $('back').onclick = () => jumpTo(position() * secondsPerBeat() - 10);
  $('forward').onclick = () => jumpTo(position() * secondsPerBeat() + 10);

  // 감상 음량은 현재 브라우저의 라이브 출력에만 적용한다.
  let lastVolume = 90;
  function setVolume(value) {
    if (value) lastVolume = value;
    $('volume').value = value;
    $('volume').style.setProperty('--level', value + '%');
    $('mute').querySelector('use').setAttribute('href', value ? '#i-volume' : '#i-mute');
    $('mute').title = value ? '음소거' : '음소거 해제';
    $('mute').setAttribute('aria-label', $('mute').title);
    Tone.Destination.volume.value = value ? 40 * Math.log10(value / 100) : -Infinity;
  }
  $('volume').oninput = e => setVolume(+e.target.value);
  $('mute').onclick = () => setVolume(+$('volume').value ? 0 : lastVolume);
  setVolume(90);

  $('reroll').addEventListener('click', () => {
    if (!state.song) return;
    state.seed += 1;
    regenerate();
    selectTarget('arr');
    setStatus(`변주 ${state.seed}번을 만들었습니다.`);
  });

  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.target.closest('input, button, select, canvas, dialog, [role="button"]')) return;
    e.preventDefault();
    if (!e.repeat && !document.querySelector('dialog[open]')) togglePlay();
  });

  // ---------- 파일 놓기 ----------

  $('open-library').onclick = () => $('library').showModal();
  $('library-close').onclick = () => $('library').close();
  $('midi-example').onclick = async () => {
    $('midi-example').disabled = true;
    try {
      const response = await fetch('samples/Blue%20Hour.mid');
      if (!response.ok) throw new Error();
      const file = new File([await response.blob()], 'Blue Hour.mid', { type: 'audio/midi' });
      if (!$('library').open) return;
      await loadFile(file);
      if (state.midiFile !== file) return;
      $('to-sound').click();
      $('to-voices').click();
      $('to-voices').focus();
    } catch {
      $('library').close();
      setStatus('MIDI 예제를 불러오지 못했습니다.', true);
    } finally {
      $('midi-example').disabled = false;
    }
  };
  $('drop').onclick = () => $('file').click();
  const drop = $('drop-overlay');
  $('file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) loadFile(f);
    e.target.value = '';
  });
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes('Files')) drop.hidden = false;
  });
  window.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) drop.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.hidden = true;
    const f = e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  for (const d of JZ.DEMOS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.id = d.id;
    const thumb = document.createElement('canvas');
    thumb.width = thumb.height = 100;
    thumb.setAttribute('aria-hidden', true);
    JZ.cover(thumb, d.name);
    const title = document.createElement('span');
    title.textContent = d.name;
    b.append(thumb, title);
    b.addEventListener('click', () => {
      const play = !!state.playing;
      loadDemo(d.id);
      if (play) playArr();
    });
    $('demo-list').appendChild(b);
  }

  function buildCredits() {
    for (const c of JZ.CREDITS) {
      const li = document.createElement('li');
      li.innerHTML = '<b></b> <span></span> <a target="_blank" rel="noopener"></a>';
      li.querySelector('b').textContent = c.what;
      li.querySelector('span').textContent = c.who;
      const a = li.querySelector('a');
      a.textContent = c.license;
      a.href = c.url;
      if (c.source) {
        const source = document.createElement('a');
        source.href = c.source;
        source.textContent = '음원 출처';
        source.target = '_blank';
        source.rel = 'noopener';
        li.append(' · ', source);
      }
      $('credits').appendChild(li);
    }
  }

  if (!JZ.arrangePiano) {
    $('tab-piano').disabled = true;
    $('tab-piano').title = '피아노 솔로 모듈을 불러오지 못했습니다';
  }
  buildSoundSets();
  const savedSet = store.get('soundset', 'studio');
  selectSoundSet(JZ.SOUND_SETS[savedSet] ? savedSet : 'studio', false);
  buildEQ();
  buildComposer();
  buildCredits();
  setModeTab('band');
  loadDemo(JZ.DEMOS[0].id);
  JZ.createWorkspace(view => {
    if (!$('status').classList.contains('error') && !$('play').disabled) setStatus('');
    refreshView(view);
  });
  requestAnimationFrame(tick);

  window.MusicGen = { state, player };
})();
