// 음표의 시작과 세기를 요약한 탐색 막대. 원본 녹음은 PCM 파형을 쓴다.
(function (root) {
  const JZ = root.JZ;
  const $ = id => document.getElementById(id);
  function createTimeline(format, move) {
    const range = $('seek'), wave = $('waveform');
    let levels = [], duration = 0, dragging = false, progress = 0;
    let lastPixel = -1;
    // 파형은 곡 또는 화면 크기가 바뀔 때만 만든다. 재생 위치가 한 픽셀 움직이면 색만 갱신한다.
    function draw() {
      const width = wave.clientWidth, height = wave.clientHeight;
      if (!width || !height) {
        wave.width = 0;
        return;
      }
      const ratio = window.devicePixelRatio || 1;
      wave.width = width * ratio;
      wave.height = height * ratio;
      const g = wave.getContext('2d');
      g.scale(ratio, ratio);
      const count = Math.floor(width / 5);
      g.fillStyle = '#fff';
      for (let i = 0; i < count; i++) {
        const value = levels[Math.floor(i * levels.length / count)] || 0;
        const h = 3 + value * (height - 4);
        g.beginPath();
        g.roundRect((i + 0.5) * width / count - 1.5, (height - h) / 2, 3, h, 1.5);
        g.fill();
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-in';
      lastPixel = -1;
      paint();
    }
    function paint() {
      const pixel = Math.round(wave.width * progress);
      if (!wave.width || pixel === lastPixel) return;
      lastPixel = pixel;
      const g = wave.getContext('2d');
      const ink = g.createLinearGradient(0, 0, wave.width, 0);
      ink.addColorStop(progress, '#f9c56d');
      ink.addColorStop(progress, '#8993ac');
      g.fillStyle = ink;
      g.fillRect(0, 0, wave.width, wave.height);
    }
    function display(seconds) {
      const next = Math.min(1, Math.max(0, seconds / (duration || 1)));
      const time = format(seconds);
      if ($('now-time').textContent !== time) {
        $('now-time').textContent = time;
        range.setAttribute('aria-valuetext', time + ' / ' + format(duration));
      }
      if (next !== progress) {
        progress = next;
        range.style.setProperty('--progress', (next * 100) + '%');
        paint();
      }
    }
    function set(total, notes, audio) {
      duration = total;
      dragging = false;
      range.max = total;
      $('total-time').textContent = format(total);
      range.setAttribute('aria-valuetext', $('now-time').textContent + ' / ' + format(total));
      const bins = new Float32Array(360);
      if (audio) {
        const samples = audio.getChannelData(0);
        const step = Math.max(1, Math.floor(samples.length / 150000));
        for (let i = 0; i < samples.length; i += step) {
          const j = Math.floor(i / samples.length * bins.length);
          bins[j] = Math.max(bins[j], Math.abs(samples[i]));
        }
      } else {
        const scale = bins.length / JZ.endOf(notes);
        for (const n of notes) {
          const from = Math.floor(n.start * scale);
          const to = Math.min(bins.length, Math.ceil((n.start + n.dur) * scale));
          for (let i = from; i < to; i++) {
            bins[i] += n.vel * (n.part === 'drums' ? 0.4 : 1) * (i === from ? 1 : 0.35);
          }
        }
      }
      const peak = Math.max(0.001, ...bins);
      levels = bins.map(x => Math.pow(x / peak, 0.6));
      draw();
    }
    range.oninput = () => { dragging = true; display(+range.value); };
    range.onchange = () => { dragging = false; move(+range.value); };
    range.onpointercancel = range.onblur = () => { dragging = false; };
    new ResizeObserver(draw).observe(wave);
    return { set, update(seconds) {
      if (dragging) return;
      range.value = seconds;
      display(seconds);
    } };
  }
  JZ.createTimeline = createTimeline;
})(window);
