// 피아노롤(캔버스)과 리드시트 코드 차트.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  // 멜로디·베이스·강조색은 스타일 팔레트(CSS 변수)를 따른다 — setPalette()
  const COLORS = {
    melody: '#F0B429',
    comp: 'rgba(140, 184, 230, 0.55)',
    bass: '#EC6B4F',
    drums: 'rgba(238, 241, 244, 0.55)',
    original: 'rgba(238, 241, 244, 0.5)',
    grid: 'rgba(238, 241, 244, 0.07)',
    bar: 'rgba(238, 241, 244, 0.18)',
    text: '#EEF1F4',
    dim: '#93A3BC',
    added: '#F0B429',
    head: '#10213F',
  };
  const LANE_TOP = 46;
  const LANE_DRUM = 30;

  // 정렬된 음표의 누적 종료 시각을 검색하면 화면 왼쪽에서 이어지는 긴 음도 놓치지 않는다.
  function indexEvents(events) {
    const ends = new Float64Array(events.length);
    let end = 0;
    events.forEach((n, i) => { ends[i] = end = Math.max(end, n.start + n.dur); });
    return (from, to) => {
      let lo = 0, hi = events.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (ends[mid] < from) lo = mid + 1;
        else hi = mid;
      }
      const visible = [];
      while (lo < events.length && events[lo].start <= to) {
        const n = events[lo++];
        if (n.start + n.dur >= from) visible.push(n);
      }
      return visible;
    };
  }

  class Roll {
    constructor(scroller, canvas, onSeek) {
      this.scroller = scroller;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.spacer = scroller.querySelector('.roll-spacer');
      this.arr = null;
      this.ppb = 26; // 박당 픽셀
      this.playhead = document.createElement('div');
      this.playhead.className = 'playhead';
      this.playhead.hidden = true;
      scroller.appendChild(this.playhead);
      this.showOriginal = true;
      scroller.addEventListener('scroll', () => this.draw());
      new ResizeObserver(() => this.resize()).observe(scroller);
      canvas.addEventListener('click', (e) => {
        if (!this.arr) return;
        const rect = canvas.getBoundingClientRect();
        const beat = (e.clientX - rect.left + scroller.scrollLeft) / this.ppb;
        onSeek(Math.max(0, Math.min(beat, this.arr.total - 1)));
      });
    }

    setPalette() {
      const css = getComputedStyle(document.documentElement);
      const v = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
      COLORS.melody = COLORS.added = v('--accent', COLORS.melody);
      COLORS.bass = v('--bass', COLORS.bass);
      this.draw();
    }

    setData(arr, song) {
      this.arr = arr;
      this.original = [];
      // 테마 구간에 원곡 멜로디를 윤곽선으로 겹쳐 보여준다
      for (const [at, from] of [[arr.headStart, 0], [arr.outStart, arr.outOffset || 0]]) {
        if (at == null) continue;
        for (const n of song.melody) {
          if (n.start >= from - 1e-6) this.original.push({ pitch: n.pitch + arr.melodyShift, start: n.start - from + at, dur: n.dur });
        }
      }
      this.visibleNotes = indexEvents(arr.notes);
      this.visibleOriginal = indexEvents(this.original);
      this.visibleChords = indexEvents(arr.chords);
      const pitched = arr.notes.filter((n) => n.part !== 'drums');
      const ps = pitched.map((n) => n.pitch).concat(this.original.map((n) => n.pitch));
      this.lo = ps.reduce((lo, p) => Math.min(lo, p), 108) - 2;
      this.hi = ps.reduce((hi, p) => Math.max(hi, p), 21) + 2;
      this.spacer.style.width = Math.ceil(arr.total * this.ppb + 40) + 'px';
      this.resize();
    }

    resize() {
      const dpr = window.devicePixelRatio || 1;
      const w = this.scroller.clientWidth, h = this.scroller.clientHeight;
      this.w = w;
      this.h = h;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.draw();
    }

    follow(beat) {
      this.playhead.hidden = beat == null;
      if (beat != null) {
        this.playhead.style.transform = 'translateX(' + Math.round(beat * this.ppb) + 'px)';
        const x = beat * this.ppb - this.scroller.scrollLeft;
        if (x > this.w * 0.72 || x < 0) this.scroller.scrollLeft = Math.max(0, beat * this.ppb - this.w * 0.25);
      }
    }

    draw() {
      const { ctx, w, h, arr } = this;
      if (!w) return;
      ctx.clearRect(0, 0, w, h);
      if (!arr) return;
      const off = this.scroller.scrollLeft;
      const ppb = this.ppb;
      const b0 = off / ppb, b1 = (off + w) / ppb;
      const noteTop = LANE_TOP + 4, noteBottom = h - LANE_DRUM - 4;
      const rowH = (noteBottom - noteTop) / (this.hi - this.lo + 1);
      const y = (p) => noteBottom - (p - this.lo + 1) * rowH;
      const x = (t) => t * ppb - off;

      // 섹션 띠와 마디선
      ctx.font = '600 12px "IBM Plex Sans KR", sans-serif';
      ctx.textBaseline = 'middle';
      for (const [i, s] of arr.sections.entries()) {
        if (arr.sections[i + 1]?.start <= b0) continue;
        const sx = x(s.start);
        if (sx > w) continue;
        ctx.fillStyle = COLORS.dim;
        ctx.fillText(s.name, Math.max(sx + 6, 6), 12);
      }
      for (let t = Math.floor(b0); t <= b1; t++) {
        const isBar = t % arr.meter === 0;
        ctx.fillStyle = isBar ? COLORS.bar : COLORS.grid;
        ctx.fillRect(Math.round(x(t)), isBar ? 24 : LANE_TOP, 1, h - (isBar ? 24 : LANE_TOP));
      }
      // 코드 이름
      ctx.font = '800 17px "Big Shoulders Display", sans-serif';
      for (const c of this.visibleChords(b0, b1)) {
        ctx.fillStyle = c.added ? COLORS.added : COLORS.text;
        ctx.fillText(c.symbol, x(c.start) + 5, 36);
      }
      // 원곡 멜로디 윤곽
      if (this.showOriginal) {
        ctx.strokeStyle = COLORS.original;
        ctx.lineWidth = 1;
        for (const n of this.visibleOriginal(b0, b1)) {
          ctx.strokeRect(x(n.start) + 0.5, y(n.pitch) + 0.5, Math.max(2, n.dur * ppb - 1), Math.max(2, rowH - 1));
        }
      }
      // 음표
      const visible = this.visibleNotes(b0, b1);
      for (const part of ['comp', 'bass', 'melody']) {
        ctx.fillStyle = COLORS[part];
        for (const n of visible) {
          if (n.part !== part || n.start + n.dur < b0 || n.start > b1) continue;
          ctx.fillRect(x(n.start), y(n.pitch), Math.max(2, n.dur * ppb - 1.5), Math.max(2, rowH - 1));
        }
      }
      // 드럼 레인
      const dy = h - LANE_DRUM;
      const rows = { crash: 0, ride: 1, ohat: 1, hat: 2, snare: 3, rim: 3, brush: 3, kick: 4 };
      ctx.fillStyle = COLORS.drums;
      for (const n of visible) {
        if (n.part !== 'drums' || n.drum === 'pop' || n.start < b0 - 1 || n.start > b1) continue;
        const r = rows[n.drum] ?? 2;
        ctx.globalAlpha = 0.35 + n.vel * 0.65;
        ctx.fillRect(x(n.start), dy + 3 + r * 5, 2, 4);
      }
      ctx.globalAlpha = 1;
    }
  }

  // 리드시트: 섹션별로 마디를 나열하고, 리하모니로 바뀐 코드는 강조한다
  function renderChart(el, arr, onSeek) {
    el.innerHTML = '';
    const bars = Math.ceil(arr.total / arr.meter);
    const sections = arr.sections.filter((s) => s.kind !== 'ending');
    const cells = [];
    const inRange = indexEvents(arr.chords);
    sections.forEach((s, si) => {
      const nextStart = sections[si + 1] ? sections[si + 1].start : bars * arr.meter;
      const group = document.createElement('section');
      group.className = 'chart-section';
      const h = document.createElement('h3');
      h.textContent = s.name;
      group.appendChild(h);
      const grid = document.createElement('div');
      grid.className = 'chart-grid';
      for (let B = s.start; B < nextStart; B += arr.meter) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'bar';
        cell.dataset.beat = B;
        const inBar = inRange(B + 1e-6, B + arr.meter - 1e-6);
        cell.setAttribute('aria-label', `${Math.round(B / arr.meter) + 1}마디 ${inBar.map(c => c.symbol).join(' ')} 재생`);
        inBar.forEach((c) => {
          const span = document.createElement('span');
          span.className = 'sym' + (c.added ? ' added' : '') + (c.start < B - 1e-6 ? ' held' : '');
          span.textContent = c.start < B - 1e-6 ? '%' : c.symbol;
          cell.appendChild(span);
        });
        cell.addEventListener('click', () => onSeek(B));
        grid.appendChild(cell);
        cells.push(cell);
      }
      group.appendChild(grid);
      el.appendChild(group);
    });
    let current = null;
    return {
      highlight(beat) {
        const idx = beat == null ? -1 : Math.floor(beat / arr.meter);
        const cell = cells[idx] || null;
        if (cell === current) return;
        if (current) current.classList.remove('now');
        current = cell;
        if (cell) cell.classList.add('now');
      },
    };
  }

  Object.assign(JZ, { Roll, renderChart, indexEvents });
})(typeof window !== 'undefined' ? window : globalThis);
