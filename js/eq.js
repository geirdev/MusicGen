// 마스터 이퀄라이저: 6밴드 설정, 프리셋, 주파수 응답 계산, 드래그로 조절하는 화면.
// 실제 소리는 player.js의 BiquadFilter 사슬이 낸다. 여기서는 같은 공식(RBJ 쿡북)으로 곡선을 그린다.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  const EQ_DEFAULT_BANDS = [
    { type: 'lowshelf', freq: 80, gain: 0, q: 0.7, label: '저음' },
    { type: 'peaking', freq: 250, gain: 0, q: 1, label: '중저음' },
    { type: 'peaking', freq: 800, gain: 0, q: 1, label: '중음' },
    { type: 'peaking', freq: 2500, gain: 0, q: 1, label: '중고음' },
    { type: 'peaking', freq: 6000, gain: 0, q: 1, label: '고음' },
    { type: 'highshelf', freq: 11000, gain: 0, q: 0.7, label: '공기감' },
  ];

  const EQ_PRESETS = {
    flat: { name: '평탄', gains: [0, 0, 0, 0, 0, 0] },
    club: { name: '재즈 클럽', gains: [3, 1.5, -1, 0.5, -1.5, -3] },
    warm: { name: '따뜻하게', gains: [2.5, 2, 0, -1, -2, -2.5] },
    bright: { name: '선명하게', gains: [-1, -1, 0, 2, 3, 3.5] },
    bass: { name: '저음 강조', gains: [6, 3, -1, 0, 0, 1] },
    melody: { name: '멜로디 강조', gains: [-2, -1, 2, 3.5, 1.5, 0] },
    air: { name: '공간감', gains: [1, -1, -1.5, 0, 2, 4.5] },
    radio: { name: '옛날 라디오', gains: [-12, -4, 4, 3, -8, -15] },
  };

  const FS = 44100;
  const F_MIN = 20, F_MAX = 20000, G_MAX = 15;

  // 밴드 하나의 응답 (dB)
  function bandDb(b, f) {
    const A = Math.pow(10, b.gain / 40);
    const w0 = (2 * Math.PI * b.freq) / FS;
    const cw = Math.cos(w0), sw = Math.sin(w0);
    let b0, b1, b2, a0, a1, a2;
    if (b.type === 'peaking') {
      const alpha = sw / (2 * b.q);
      b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A;
      a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A;
    } else {
      const alpha = (sw / 2) * Math.SQRT2; // 웹 오디오 셸빙 필터는 기울기 S = 1
      const sa = 2 * Math.sqrt(A) * alpha;
      if (b.type === 'lowshelf') {
        b0 = A * (A + 1 - (A - 1) * cw + sa); b1 = 2 * A * (A - 1 - (A + 1) * cw); b2 = A * (A + 1 - (A - 1) * cw - sa);
        a0 = A + 1 + (A - 1) * cw + sa; a1 = -2 * (A - 1 + (A + 1) * cw); a2 = A + 1 + (A - 1) * cw - sa;
      } else {
        b0 = A * (A + 1 + (A - 1) * cw + sa); b1 = -2 * A * (A - 1 + (A + 1) * cw); b2 = A * (A + 1 + (A - 1) * cw - sa);
        a0 = A + 1 - (A - 1) * cw + sa; a1 = 2 * (A - 1 - (A + 1) * cw); a2 = A + 1 - (A - 1) * cw - sa;
      }
    }
    const w = (2 * Math.PI * f) / FS;
    const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2);
    const dr = a0 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
    return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
  }

  function totalDb(bands, f) {
    let s = 0;
    for (const b of bands) if (b.gain) s += bandDb(b, f);
    return s;
  }

  const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

  class EqualizerUI {
    // opts: { getAnalyser(): Tone.FFT|null, onChange(eq), readout: element }
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = opts;
      this.eq = { bands: EQ_DEFAULT_BANDS.map((b) => ({ ...b })), bypass: false };
      this.sel = 2;
      this.drag = null;
      this.bars = new Float32Array(72);
      this.peaks = new Float32Array(72);
      this.peakHold = new Float32Array(72);
      this.visible = true;
      new ResizeObserver(() => this.resize()).observe(canvas);
      new IntersectionObserver((es) => { this.visible = es[0].isIntersecting; }).observe(canvas);
      canvas.addEventListener('pointerdown', (e) => this.onDown(e));
      canvas.addEventListener('pointermove', (e) => this.onMove(e));
      canvas.addEventListener('pointerup', (e) => this.onUp(e));
      canvas.addEventListener('pointercancel', (e) => this.onUp(e));
      canvas.addEventListener('dblclick', (e) => this.onDouble(e));
      canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
      canvas.addEventListener('keydown', (e) => this.onKey(e));
      this.resize();
      const loop = () => {
        if (this.visible && (this.dirty || this.opts.isPlaying() || this.peaks.some(x => x > 0.01))) {
          this.draw();
          this.dirty = false;
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }

    set(eq) {
      this.eq = { bands: eq.bands.map((b) => ({ ...b })), bypass: !!eq.bypass };
      this.updateReadout();
    }

    changed() {
      this.updateReadout();
      this.opts.onChange({ bands: this.eq.bands.map((b) => ({ ...b })), bypass: this.eq.bypass });
    }

    invalidate() {
      this.dirty = true;
      this.curve = null;
    }

    resize() {
      this.invalidate();
      const dpr = window.devicePixelRatio || 1;
      const r = this.canvas.getBoundingClientRect();
      this.w = r.width;
      this.h = r.height;
      this.canvas.width = Math.round(r.width * dpr);
      this.canvas.height = Math.round(r.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // 좌표 변환: 가로는 로그 주파수, 세로는 ±15 dB
    x(f) { return 34 + ((Math.log10(f) - Math.log10(F_MIN)) / (Math.log10(F_MAX) - Math.log10(F_MIN))) * (this.w - 46); }
    f(x) { return Math.pow(10, Math.log10(F_MIN) + ((x - 34) / (this.w - 46)) * (Math.log10(F_MAX) - Math.log10(F_MIN))); }
    y(db) { return 14 + ((G_MAX - db) / (2 * G_MAX)) * (this.h - 40); }
    db(y) { return G_MAX - ((y - 14) / (this.h - 40)) * 2 * G_MAX; }

    handleAt(px, py) {
      let best = -1, bd = 18;
      this.eq.bands.forEach((b, i) => {
        const d = Math.hypot(px - this.x(b.freq), py - this.y(b.gain));
        if (d < bd) { bd = d; best = i; }
      });
      return best;
    }

    pos(e) {
      const r = this.canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    }

    onDown(e) {
      const [px, py] = this.pos(e);
      let i = this.handleAt(px, py);
      // 손잡이가 아닌 곳을 누르면 가장 가까운 주파수의 밴드를 잡는다
      if (i < 0) {
        const f = this.f(px);
        let bd = Infinity;
        this.eq.bands.forEach((b, k) => {
          const d = Math.abs(Math.log(b.freq / f));
          if (d < bd) { bd = d; i = k; }
        });
      }
      this.sel = i;
      this.dirty = true;
      // 그냥 누르기만 하면 밴드를 고르기만 하고, 실제로 끌어야 값이 바뀐다
      this.drag = { id: e.pointerId, x0: px, y0: py, moved: false };
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.focus({ preventScroll: true });
      this.updateReadout();
    }

    onMove(e) {
      const [px, py] = this.pos(e);
      if (!this.drag) {
        this.canvas.style.cursor = this.handleAt(px, py) >= 0 ? 'grab' : 'crosshair';
        return;
      }
      if (!this.drag.moved) {
        if (Math.hypot(px - this.drag.x0, py - this.drag.y0) < 4) return;
        this.drag.moved = true;
      }
      const b = this.eq.bands[this.sel];
      b.freq = Math.round(Math.min(F_MAX * 0.9, Math.max(F_MIN * 1.5, this.f(px))));
      b.gain = Math.round(Math.min(G_MAX, Math.max(-G_MAX, this.db(py))) * 2) / 2;
      this.canvas.style.cursor = 'grabbing';
      this.changed();
    }

    onUp(e) {
      if (this.drag && this.drag.id === e.pointerId) this.drag = null;
    }

    onDouble(e) {
      const i = this.handleAt(...this.pos(e));
      if (i < 0) return;
      this.eq.bands[i].gain = 0;
      this.changed();
    }

    onWheel(e) {
      const i = this.handleAt(...this.pos(e));
      if (i < 0) return;
      e.preventDefault();
      const b = this.eq.bands[i];
      if (b.type !== 'peaking') return;
      b.q = Math.round(Math.min(8, Math.max(0.3, b.q * (e.deltaY < 0 ? 1.12 : 1 / 1.12))) * 100) / 100;
      this.sel = i;
      this.changed();
    }

    onKey(e) {
      const b = this.eq.bands[this.sel];
      const k = e.key;
      if (k === 'Tab') return;
      if (k === 'ArrowUp' || k === 'ArrowDown') b.gain = Math.max(-G_MAX, Math.min(G_MAX, b.gain + (k === 'ArrowUp' ? 0.5 : -0.5)));
      else if ((k === 'ArrowLeft' || k === 'ArrowRight') && e.shiftKey) b.freq = Math.round(Math.max(30, Math.min(18000, b.freq * (k === 'ArrowRight' ? 1.06 : 1 / 1.06))));
      else if (k === 'ArrowLeft' || k === 'ArrowRight') this.sel = (this.sel + (k === 'ArrowRight' ? 1 : this.eq.bands.length - 1)) % this.eq.bands.length;
      else if (k === '0') b.gain = 0;
      else return;
      e.preventDefault();
      this.changed();
    }

    updateReadout() {
      this.invalidate();
      const el = this.opts.readout;
      if (!el) return;
      const b = this.eq.bands[this.sel];
      const fq = b.freq >= 1000 ? (b.freq / 1000).toFixed(b.freq >= 10000 ? 0 : 1) + ' kHz' : b.freq + ' Hz';
      el.innerHTML = `<b>${b.label}</b><span>${fq}</span><span>${b.gain > 0 ? '+' : ''}${b.gain.toFixed(1)} dB</span>${b.type === 'peaking' ? `<span>폭 Q ${b.q.toFixed(2)}</span>` : ''}`;
    }

    // 스펙트럼 막대: 로그 간격 72개, 빠르게 오르고 천천히 떨어진다
    spectrum() {
      const fft = this.opts.getAnalyser && this.opts.getAnalyser();
      const N = this.bars.length;
      let vals = null;
      if (fft && this.opts.isPlaying && this.opts.isPlaying()) vals = fft.getValue();
      const binHz = FS / 2 / (vals ? vals.length : 2048);
      for (let i = 0; i < N; i++) {
        const f0 = 25 * Math.pow(18000 / 25, i / N), f1 = 25 * Math.pow(18000 / 25, (i + 1) / N);
        let v = 0;
        if (vals) {
          let m = -Infinity;
          for (let k = Math.floor(f0 / binHz); k <= Math.ceil(f1 / binHz) && k < vals.length; k++) m = Math.max(m, vals[k]);
          // 고음으로 갈수록 에너지가 줄어드니 기울기를 보정해 보기 좋게
          const tilt = 4.5 * Math.log2(Math.max(1, (f0 + f1) / 2 / 200));
          v = Math.max(0, Math.min(1, (m + tilt + 88) / 70));
        }
        this.bars[i] = v > this.bars[i] ? v * 0.6 + this.bars[i] * 0.4 : this.bars[i] * 0.9;
        if (this.bars[i] >= this.peaks[i]) { this.peaks[i] = this.bars[i]; this.peakHold[i] = 24; }
        else if (this.peakHold[i] > 0) this.peakHold[i]--;
        else this.peaks[i] = Math.max(0, this.peaks[i] - 0.012);
      }
    }

    draw() {
      const { ctx, w, h } = this;
      if (!w) return;
      const accent = cssVar('--accent', '#F0B429');
      const paper = cssVar('--paper', '#EEF1F4');
      const muted = cssVar('--muted', '#A3B2C9');
      ctx.clearRect(0, 0, w, h);
      const top = this.y(G_MAX), bottom = this.y(-G_MAX), zero = this.y(0);

      // 격자
      ctx.font = '500 11px "IBM Plex Sans KR", sans-serif';
      ctx.textBaseline = 'middle';
      for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
        const xx = Math.round(this.x(f)) + 0.5;
        ctx.strokeStyle = 'rgba(238, 241, 244, 0.07)';
        ctx.beginPath(); ctx.moveTo(xx, top); ctx.lineTo(xx, bottom); ctx.stroke();
        ctx.fillStyle = muted;
        ctx.textAlign = 'center';
        ctx.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), xx, h - 10);
      }
      for (const g of [-12, -6, 0, 6, 12]) {
        const yy = Math.round(this.y(g)) + 0.5;
        ctx.strokeStyle = g === 0 ? 'rgba(238, 241, 244, 0.22)' : 'rgba(238, 241, 244, 0.07)';
        ctx.beginPath(); ctx.moveTo(34, yy); ctx.lineTo(w - 12, yy); ctx.stroke();
        ctx.fillStyle = muted;
        ctx.textAlign = 'right';
        ctx.fillText((g > 0 ? '+' : '') + g, 28, yy);
      }

      // 스펙트럼
      this.spectrum();
      const N = this.bars.length;
      const x0 = 34, span = w - 46, bw = span / N;
      const grad = ctx.createLinearGradient(0, top, 0, bottom);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, 'rgba(238, 241, 244, 0.05)');
      for (let i = 0; i < N; i++) {
        const v = this.bars[i];
        const bx = x0 + i * bw + 1;
        if (v > 0.002) {
          ctx.globalAlpha = 0.28 + v * 0.5;
          ctx.fillStyle = grad;
          ctx.fillRect(bx, bottom - v * (bottom - top), Math.max(1, bw - 2), v * (bottom - top));
        }
        if (this.peaks[i] > 0.01) {
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = paper;
          ctx.fillRect(bx, bottom - this.peaks[i] * (bottom - top) - 2, Math.max(1, bw - 2), 2);
        }
      }
      ctx.globalAlpha = 1;

      // 응답 곡선
      if (!this.curve) {
        const bands = this.eq.bypass ? [] : this.eq.bands;
        this.curve = [];
        for (let px = 34; px <= w - 12; px += 2) {
          this.curve.push([px, this.y(Math.max(-G_MAX, Math.min(G_MAX, totalDb(bands, this.f(px)))))]);
        }
      }
      const pts = this.curve;
      if (!pts.length) return;
      const fill = ctx.createLinearGradient(0, top, 0, bottom);
      fill.addColorStop(0, accent + '66');
      fill.addColorStop(0.5, accent + '14');
      fill.addColorStop(1, accent + '66');
      ctx.beginPath();
      ctx.moveTo(pts[0][0], zero);
      for (const [px, py] of pts) ctx.lineTo(px, py);
      ctx.lineTo(pts[pts.length - 1][0], zero);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = this.eq.bypass ? muted : paper;
      ctx.setLineDash(this.eq.bypass ? [6, 6] : []);
      ctx.shadowColor = accent;
      ctx.shadowBlur = this.eq.bypass ? 0 : 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.setLineDash([]);

      // 손잡이
      this.eq.bands.forEach((b, i) => {
        const hx = this.x(b.freq), hy = this.y(this.eq.bypass ? 0 : b.gain);
        const on = i === this.sel;
        ctx.beginPath();
        ctx.arc(hx, hy, on ? 10 : 8, 0, Math.PI * 2);
        ctx.fillStyle = on ? accent : 'rgba(16, 24, 40, 0.85)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = on ? paper : accent;
        ctx.stroke();
        ctx.fillStyle = on ? 'rgba(16, 24, 40, 0.95)' : paper;
        ctx.textAlign = 'center';
        ctx.font = '700 10px "IBM Plex Sans KR", sans-serif';
        ctx.fillText(String(i + 1), hx, hy + 0.5);
      });
    }
  }

  Object.assign(JZ, { EQ_DEFAULT_BANDS, EQ_PRESETS, EqualizerUI, eqBandDb: bandDb });
})(typeof window !== 'undefined' ? window : globalThis);
