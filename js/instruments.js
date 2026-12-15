// 재생 대상의 악기 배정만 편집한다. 원본 음표와 스타일 프리셋은 수정하지 않는다.
(function (root) {
  const JZ = root.JZ;
  const $ = id => document.getElementById(id);
  const labels = { melody: '멜로디', comp: '반주', bass: '베이스', drums: '드럼' };
  const hands = { melody: '오른손', comp: '왼손' };
  const gm = [
    '그랜드 피아노', '브라이트 피아노', '일렉트릭 그랜드', '홍키통크 피아노', '일렉트릭 피아노 1', '일렉트릭 피아노 2', '하프시코드', '클라비넷',
    '첼레스타', '글로켄슈필', '뮤직 박스', '비브라폰', '마림바', '실로폰', '튜블러 벨', '덜시머',
    '드로바 오르간', '퍼커시브 오르간', '록 오르간', '파이프 오르간', '리드 오르간', '아코디언', '하모니카', '반도네온',
    '나일론 기타', '스틸 기타', '재즈 기타', '클린 기타', '뮤트 기타', '오버드라이브 기타', '디스토션 기타', '기타 하모닉스',
    '더블베이스', '핑거 베이스', '피크 베이스', '프렛리스 베이스', '슬랩 베이스 1', '슬랩 베이스 2', '신스 베이스 1', '신스 베이스 2',
    '바이올린', '비올라', '첼로', '콘트라베이스', '트레몰로 현악기', '피치카토', '하프', '팀파니',
    '스트링 앙상블 1', '스트링 앙상블 2', '신스 스트링 1', '신스 스트링 2', '합창 아', '합창 우', '신스 보이스', '오케스트라 히트',
    '트럼펫', '트롬본', '튜바', '뮤트 트럼펫', '프렌치 호른', '브라스 섹션', '신스 브라스 1', '신스 브라스 2',
    '소프라노 색소폰', '알토 색소폰', '테너 색소폰', '바리톤 색소폰', '오보에', '잉글리시 호른', '바순', '클라리넷',
    '피콜로', '플루트', '리코더', '팬 플루트', '병 소리', '샤쿠하치', '휘파람', '오카리나',
    '사각파 리드', '톱니파 리드', '칼리오페 리드', '치프 리드', '차랑 리드', '보이스 리드', '5도 리드', '베이스 리드',
    '뉴에이지 패드', '웜 패드', '폴리 신스 패드', '합창 패드', '현악 패드', '메탈릭 패드', '헤일로 패드', '스윕 패드',
    '비', '사운드트랙', '크리스털', '분위기', '브라이트니스', '고블린', '에코', '공상 과학',
    '시타르', '밴조', '샤미센', '고토', '칼림바', '백파이프', '피들', '샤나이',
    '팅클 벨', '아고고', '스틸 드럼', '우드 블록', '타이코', '멜로딕 톰', '신스 드럼', '리버스 심벌',
    '기타 프렛 노이즈', '숨소리', '파도 소리', '새소리', '전화벨', '헬리콥터', '박수', '총성',
  ];
  const nameOf = (program, kit) => kit ? (JZ.DRUM_KITS[program] || '키트 ' + (program + 1)) : gm[program];
  const number = n => String(n).padStart(2, '0');

  function drawInstruments(state, original, setKey, onChange) {
    const { voices, arr, input, mode } = state;
    const scope = original ? 'source' : arr.ensemble ? 'ensemble' : mode;
    const settings = voices[scope];
    const tracked = original || !!arr.ensemble;
    const parts = original ? input.tracks.map((t, id) => ({ ...t, id })).filter(t => t.count)
      : arr.ensemble ? arr.tracks.filter(t => t.count)
      : Object.entries(JZ.partPrograms(arr)).map(([id, program]) => ({
        id, name: (arr.piano ? hands : labels)[id], program, isDrum: id === 'drums',
      }));

    const target = original ? '원본 MIDI' : '편곡 · ' + JZ.ENSEMBLE_STYLES[arr.style].name;
    $('voice-title').textContent = target + ' · ' + parts.length + '개 파트';
    $('voice-mode').hidden = original;
    $('voice-part').textContent = tracked ? '트랙 · 채널' : '파트';
    const midiArrangement = !original && state.midi;
    const inherit = midiArrangement && arr.ensemble;
    $('voice-help').textContent = original
      ? '원본 설정은 편곡에도 이어집니다. 피치 벤드를 들으려면 GeneralUser GS를 선택하세요.'
      : inherit ? '‘원곡’은 원본 MIDI에서 선택한 악기와 곡 중간의 악기 변경을 따릅니다. 여기서 바꾼 설정은 편곡에만 적용됩니다.'
      : '악기는 MIDI에도 저장됩니다. 가상악기는 재생과 WAV·MP3에 적용됩니다.';
    $('voice-reset').textContent = original ? '원본으로 복원' : '설정 초기화';
    $('voice-reset').disabled = !parts.some(t => settings[t.id]) && !(midiArrangement && voices.ensembleSet);
    $('voice-reset').onclick = () => {
      for (const t of parts) delete settings[t.id];
      if (midiArrangement) delete voices.ensembleSet;
      onChange(original ? '원본 악기를 복원했습니다.' : '현재 편성의 기본 악기를 복원했습니다.');
    };
    const rows = $('voice-rows');
    const focus = rows.contains(document.activeElement) ? document.activeElement.id : null;
    rows.replaceChildren();
    for (const t of parts) {
      const { id, isDrum } = t;
      const source = t.source != null ? voices.source[t.source] || {} : null;
      const program = source?.program ?? t.program ?? 0;
      const choice = settings[id] || {};
      const row = document.createElement('div');
      row.className = 'voice-grid voice-row';
      const title = t.name || '트랙 ' + ((t.source ?? id) + 1);
      const detail = tracked ? 'CH ' + number((t.channel ?? (isDrum ? 9 : id % 9)) + 1)
        + (isDrum ? ' · 드럼' : '') + (t.changes && source?.program == null && choice.program == null ? ' · 악기 변경 있음' : '')
        + (inherit && !source ? ' · 추가 파트' : '') : '';
      const heading = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = title;
      heading.append(name);
      if (detail) {
        const small = document.createElement('small');
        small.textContent = detail;
        heading.append(small);
      }
      row.append(heading);
      function field(key, label, hint) {
        const container = document.createElement('label');
        const select = document.createElement('select');
        select.id = 'voice-' + id + '-' + key;
        select.setAttribute('aria-label', [title, detail, label].filter(Boolean).join(' '));
        select.add(new Option(hint, ''));
        select.onchange = () => {
          const next = { ...settings[id] };
          if (!select.value) delete next[key];
          else next[key] = key === 'program' ? Number(select.value) : select.value;
          if (Object.keys(next).length) settings[id] = next;
          else delete settings[id];
          onChange();
        };
        const caption = document.createElement('span');
        caption.textContent = label;
        container.append(caption, select);
        row.append(container);
        return select;
      }
      const patch = field('program', '악기', (original ? '원본' : source ? '원곡' : '기본') + ' · ' + nameOf(program, isDrum));
      if (isDrum) {
        for (const [k, label] of Object.entries(JZ.DRUM_KITS)) patch.add(new Option(label + ' 키트', k));
      } else {
        JZ.GM_GROUPS.forEach((family, index) => {
          const group = document.createElement('optgroup');
          group.label = family;
          for (let n = index * 8; n < index * 8 + 8; n++) {
            group.append(new Option(String(n + 1).padStart(3, '0') + '  ' + gm[n] + ' · ' + JZ.GM_NAMES[n], n));
          }
          patch.append(group);
        });
      }
      patch.value = choice.program ?? '';
      const p = choice.program ?? program;
      const sound = key => JZ.bankLabel(key, p, isDrum, tracked, !tracked && p === 38 && choice.program == null);
      const bank = field('set', '가상악기', (source?.set ? '원곡' : '기본') + ' · ' + sound(source?.set || setKey));
      const shown = new Set();
      for (const key of ['gs', 'musyng', 'detail', 'fluid', 'fatboy', 'studio', 'classic', 'light']) {
        const label = sound(key);
        // 악기를 바꿔서 중복된 경우에도 사용자가 지정한 세트는 유지한다.
        if (shown.has(label) && key !== choice.set) continue;
        shown.add(label);
        bank.add(new Option(label, key));
      }
      bank.value = choice.set || '';
      rows.append(row);
    }
    if (focus) $(focus)?.focus({ preventScroll: true });
  }

  JZ.drawInstruments = drawInstruments;
})(window);
