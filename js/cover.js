// 같은 곡은 같은 풍경을 쓰도록 제목으로 난수와 색을 정한다. 재생 중에는 다시 그리지 않는다.
(function (root) {
  const JZ = root.JZ;
  const scenes = [
    ['#08132f', '#194780', '#639bd2', '#ffc684', '#385887', '#102e53', '#06142a'],
    ['#412236', '#ae4a47', '#ef855d', '#ffe8ac', '#a95348', '#592739', '#271629'],
    ['#142339', '#126568', '#59aea4', '#fee5a1', '#286967', '#104a4b', '#031f2d'],
    ['#21173d', '#553e96', '#c688c1', '#ffba8a', '#7c538a', '#462f64', '#18142f'],
  ];
  function cover(canvas, name) {
    if (canvas.dataset.name === name) return;
    canvas.dataset.name = name;
    const seed = Array.from(name).reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 83);
    const demo = JZ.DEMOS.findIndex(d => d.name === name);
    const index = demo < 0 ? seed % scenes.length : demo;
    const [sky, mid, light, sun, far, near, ink] = scenes[index];
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const size = canvas.width;
    g.setTransform(size / 900, 0, 0, size / 900, 0, 0);
    let r = seed;
    const rand = () => ((r = (Math.imul(1664525, r) + 1013904223) >>> 0) / 4294967296);
    const rect = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    const circle = (x, y, radius, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, radius, 0, Math.PI * 2);
      g.fill();
    };
    function gradient(y1, y2, colors) {
      const f = g.createLinearGradient(0, y1, 0, y2);
      colors.forEach(([stop, color]) => f.addColorStop(stop, color));
      return f;
    }
    function glow(x, y, radius, color) {
      const f = g.createRadialGradient(x, y, 0, x, y, radius);
      f.addColorStop(0, color);
      f.addColorStop(1, color.slice(0, 7) + '00');
      circle(x, y, radius, f);
    }
    function path(color, points) {
      g.fillStyle = color;
      g.beginPath();
      for (const [x, y] of points) g.lineTo(x, y);
      g.fill();
    }
    const horizon = 628;
    const mx = 442 + rand() * 130, my = 244 + rand() * 60;
    rect(gradient(0, horizon, [[0, sky], [0.46, mid], [0.79, light], [0.96, sun]]), 0, 0, 900, horizon);
    glow(mx, my, 275, '#fbe4a725');
    const cream = '#fff1bf';
    for (let i = 0; i < 630; i++) {
      const x = rand() * 900, y = Math.pow(rand(), 1.3) * 480;
      const length = (i % 53 === 0 ? 5 + 7 * rand() : 0.4 + rand() * 1.45);
      if (Math.hypot(x - mx, y - my) < 110) continue;
      g.globalAlpha = 0.28 + rand() * 0.72;
      if (length < 4) circle(x, y, length, cream);
      else {
        const a = length;
        glow(x, y, a * 2.8, '#ffce7970');
        path(cream, [[x - a,y],[x-1.4,y-1.4],[x,y-a*1.45],[x+1.4,y-1.4],[x+a,y],[x+1.4,y+1.4],[x,y+a*1.45],[x-1.4,y+1.4]]);
      }
    }
    g.globalAlpha = 1;
    for (const [x, y, w] of [[136, 307, 225], [691, 164, 110], [293, 196, 68]]) {
      const tail = g.createLinearGradient(x, y, x + w, y - w * 0.62);
      tail.addColorStop(0, cream);
      tail.addColorStop(1, '#ffe1a100');
      path(tail, [[x,y],[x+w,y-w*0.62],[x,y+2.7]]);
      glow(x, y, 12, '#ffdd8890');
    }
    glow(mx, my, 154, '#ffda7860');
    if (index === 0 || index === 3) {
      // 두 원호로 만든 초승달
      g.save();
      g.translate(mx, my);
      g.rotate(-0.46);
      g.fillStyle = cream;
      g.beginPath();
      g.arc(0, 0, 86, 1.26, Math.PI * 2 - 1.26);
      g.arc(52.6, 0, 86, Math.PI + 1.26, Math.PI - 1.26, true);
      g.fill();
      g.restore();
    } else circle(mx, my, 90, cream);
    for (let i = 0; i < 48; i++) {
      const x = rand() * 1050 - 180, y = 407 + rand() * 140;
      const w = rand() * 190 + 10;
      path('#ffe5b32b', [[x,y],[x+w*0.64,y-rand()*6],[x+w,y-2],[x+w*0.5,y+1]]);
    }
    function tree(x, y, h, color) {
      rect(color, x - h * 0.01, y - h * 0.78, h * 0.02, h * 0.78 + 1);
      for (let j = 0; j < 9; j++) {
        const w = h * (j + 1) * 0.016;
        const t = y - h * (1 - j * 0.084);
        path(color, [[x,t],[x+w,t+h*0.24],[x,t+h*0.19],[x-w,t+h*0.24]]);
      }
    }
    function ridge(y, amplitude, color, forest = 0) {
      const phase = rand() * 8;
      let rough = 0;
      for (let x = 0; x < 900; x += 2) {
        rough = rough * 0.98 + (rand() - 0.5) * 4;
        const height = Math.abs(x - 465) / 450 * 0.96 + 0.19 * Math.sin(x / 64 + phase) + 0.07 * Math.sin(x / 23);
        const t = Math.min(horizon, y - height * amplitude + rough);
        rect(color, x, t, 2, horizon - t + 1);
        if (forest && rand() < 0.55) tree(x, t + 3, forest * (0.2 + rand()), color);
      }
    }
    ridge(545, 162, far);
    ridge(576, 128, mid, 12);
    ridge(602, 108, near, 32);
    ridge(635, 69, ink, 45);
    rect(gradient(horizon, 900, [[0, light], [0.38, mid], [1, sky]]), 0, horizon, 900, 275);
    for (let i = 0; i < 1160; i++) {
      const x = rand() * 900, y = rand() * 280;
      const close = Math.abs(x - mx) < (y * 0.55 + 46) * rand();
      rect(close ? '#ffe3a4b0' : rand() < 0.6 ? ink + '4d' : light + '69',
        x, horizon + y, rand() * (close ? 42 : 85), rand() * 2.7 + 0.7);
    }
    path(ink, [[0,565],[192,620],[360,646],[0,653]]);
    path(ink, [[900,532],[630,655],[555,663],[900,679]]);
    for (let i = 0; i < 41; i++) {
      const x = rand() * 228;
      tree(x, 620 + x * 0.09, (250 - x) * (rand() * 0.9 + 0.3), ink);
      tree(900 - x, 654, (260 - x) * (rand() * 0.7 + 0.22), ink);
    }
    // 호숫가의 작은 집과 물 위의 창문 불빛
    const x = 706, y = 650;
    rect(ink, x - 40, y - 46, 88, 51);
    path(ink, [[x-58,y-39],[x-18,y-78],[x+24,y-78],[x+63,y-39]]);
    rect(ink, x+18, y-88, 9, 32);
    for (const dx of [-30,-18,9,23]) {
      glow(x+dx, y-25, 25, '#ff963186');
      rect('#ffcc65', x+dx, y-32, 8, 14);
    }
    for (let i = 0; i < 80; i++) rect('#ffb25685', x+rand()*65-32, y+25+rand()*69, rand()*13, 1.5);
    for (let i = 0; i < 85; i++) {
      const x = rand() * 900;
      const h = Math.max(0, Math.abs(x - 442) - 125) * 0.64;
      tree(x, 910, h * (0.3 + rand()), ink);
    }
    // 종이 질감
    const pixels = g.getImageData(0, 0, size, size);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const noise = (rand() + rand() - 1) * 15;
      for (let c = 0; c < 3; c++) pixels.data[i + c] += noise;
    }
    g.putImageData(pixels, 0, 0);
  }

  JZ.cover = cover;
})(window);
