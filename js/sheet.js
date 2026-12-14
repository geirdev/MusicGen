// 오선보는 이 탭에 처음 들어올 때만 불러오고 현재 페이지의 마디만 그린다.
(function (root) {
  const JZ = root.JZ;
  const { notationPage, startBeat, scoreBar } = JZ.notation;
  const $ = id => document.getElementById(id);

  function createSheet(seek) {
    const sheet = $('sheet'), viewport = $('sheet-scroll');
    const follow = $('follow');
    let arr = null, loading = false, active = -1, first = 0, count = 0, width = 0, bars = 0;
    const buttons = new Map();

    // 실제 SVG의 마디선을 기준으로 마우스와 키보드로 선택할 수 있는 구역을 만든다.
    function addTargets() {
      buttons.clear();
      const svg = sheet.querySelector('svg');
      const box = svg.getBoundingClientRect();
      const lines = [];
      for (const bar of svg.querySelectorAll('.abcjs-bar')) {
        const line = Number(bar.getAttribute('class').match(/abcjs-l(\d+)/)[1]);
        const row = lines[line] || (lines[line] = { top: box.height, bottom: 0, ends: [] });
        const rect = bar.getBoundingClientRect();
        row.top = Math.min(row.top, rect.top - box.top);
        row.bottom = Math.max(row.bottom, rect.bottom - box.top);
        if (bar.classList.contains('abcjs-v0')) row.ends.push(rect.right - box.left);
      }
      let number = first;
      lines.forEach((line, i) => {
        const top = i ? (lines[i - 1].bottom + line.top) / 2 : 0;
        const bottom = i + 1 < lines.length ? (line.bottom + lines[i + 1].top) / 2 : box.height;
        let left = 0;
        for (const right of line.ends) {
          const index = number++;
          const b = document.createElement('button');
          b.className = 'measure';
          b.type = 'button';
          b.dataset.bar = index + 1;
          b.setAttribute('aria-label', (index + 1) + '마디부터 재생');
          b.style.left = left / box.width * 100 + '%';
          b.style.width = (right - left) / box.width * 100 + '%';
          b.style.top = top / box.height * 100 + '%';
          b.style.height = (bottom - top) / box.height * 100 + '%';
          b.onclick = () => {
            follow.checked = true;
            seek(startBeat(arr, index));
          };
          sheet.append(b);
          buttons.set(index, b);
          left = right;
        }
      });
      buttons.get(active)?.classList.add('current');
    }

    function render(anchor) {
      if (!arr || !viewport.clientWidth) return;
      if (!root.ABCJS) {
        if (loading) return;
        loading = true;
        sheet.textContent = '악보를 준비하는 중…';
        const script = document.createElement('script');
        script.src = 'vendor/abcjs-basic-min.js';
        script.onload = () => { loading = false; render(active < 0 ? first : active); };
        script.onerror = () => {
          loading = false;
          sheet.textContent = '오선보를 불러올 수 없습니다. 코드 차트에서 진행을 확인하세요.';
        };
        document.head.append(script);
        return;
      }
      width = viewport.clientWidth;
      const zoom = Number($('zoom').value);
      sheet.style.minWidth = Math.round(zoom * Math.min(290, width)) + 'px';
      const staffwidth = Math.max(290, Math.round(width / zoom));
      const columns = arr.piano
        ? Math.max(1, Math.min(4, Math.floor(staffwidth / ($('simplify').checked ? 246 : 315))))
        : Math.max(1, Math.min(4, Math.floor(staffwidth / 161)));
      count = columns * (arr.piano ? 2 : 3);
      first = Math.floor(Math.max(0, Math.min(bars - 1, anchor)) / count) * count;
      $('page-number').textContent = (first / count + 1) + ' / ' + Math.ceil(bars / count);
      $('prev-page').disabled = first === 0;
      $('next-page').disabled = first + count >= bars;
      $('sheet-title').textContent = arr.name;
      $('sheet-info').textContent = [arr.piano ? '양손 피아노' : '멜로디와 코드',
        JZ.keyName(arr.key), arr.bpm + ' BPM', (first + 1) + '–' + Math.min(bars, first + count) + '마디'].join('   ·   ');
      sheet.replaceChildren();
      root.ABCJS.renderAbc(sheet, notationPage(arr, first, count, columns, $('simplify').checked), {
        responsive: 'resize', add_classes: true, staffwidth,
        paddingtop: 8, paddingbottom: 12, paddingleft: 4, paddingright: 4,
        foregroundColor: '#19202e', stretchlast: 0.5,
      });
      addTargets();
    }

    function turn(delta) {
      if (active !== -1) follow.checked = false;
      render(first + delta * count);
    }
    $('prev-page').onclick = () => turn(-1);
    $('next-page').onclick = () => turn(1);
    $('simplify').onchange = $('zoom').onchange = () => render(follow.checked && active >= 0 ? active : first);
    follow.onchange = () => { if (follow.checked && active >= 0) render(active); };
    new ResizeObserver(() => {
      if (viewport.clientWidth && width !== viewport.clientWidth) render(follow.checked && active >= 0 ? active : first);
    }).observe(viewport);
    return {
      show(next) {
        if (arr !== next) {
          arr = next;
          $('release-tool').hidden = !arr.piano;
          bars = Math.ceil(arr.score.total / arr.meter);
          active = -1;
          first = 0;
          render(0);
        } else if (width !== viewport.clientWidth) render(first);
      },
      highlight(beat) {
        const index = beat == null ? -1 : scoreBar(arr, beat);
        if (index === active) return;
        buttons.get(active)?.classList.remove('current');
        active = index;
        if (index === -1) return;
        if (follow.checked && !buttons.has(index)) render(index);
        const target = buttons.get(index);
        target?.classList.add('current');
        if (target && follow.checked) {
          const rect = target.getBoundingClientRect();
          const bounds = viewport.getBoundingClientRect();
          if (rect.left < bounds.left || rect.right > bounds.right ||
            rect.bottom > $('dock').getBoundingClientRect().top || rect.top < document.querySelector('.topbar').offsetHeight) {
            target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        }
      },
    };
  }
  JZ.createSheet = createSheet;
})(window);
