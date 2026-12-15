(function (root) {
  const JZ = root.JZ;
  const names = { melody: '멜로디', comp: '컴핑', bass: '베이스', drums: '드럼' };
  function createMixer(el, onChange) {
    const parts = document.getElementById('parts');
    let visible = [];
    let mix = JZ.defaultMix();
    const fields = [
      ['db', '음량', -36, 12, ' dB'], ['pan', '좌우', -100, 100, ''], ['reverb', '리버브', 0, 200, '%'],
    ];
    function draw(arr) {
      const labels = arr?.piano ? { melody: '오른손', comp: '왼손' } : arr?.ensemble ? {} : names;
      if (arr?.ensemble) {
        for (const t of arr.tracks) {
          if (!t.count) continue;
          const key = JZ.channelMix(t.channel);
          const text = t.name || '트랙 ' + (t.source + 1);
          labels[key] = labels[key] ? labels[key] + ' · ' + text : (t.channel + 1) + '. ' + text;
        }
      }
      visible = Object.keys(labels);
      el.replaceChildren();
      parts.replaceChildren(parts.querySelector('legend'));
      for (const [part, name] of Object.entries(labels)) {
        const v = mix[part] ??= JZ.defaultMix().comp;
        const label = document.createElement('label');
        label.className = 'part-' + part;
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = part;
        cb.checked = v.on;
        cb.onchange = () => { v.on = cb.checked; onChange(); };
        label.append(cb, name);
        parts.append(label);
        const row = document.createElement('div');
        row.className = 'mix-row';
        const heading = document.createElement('b');
        heading.textContent = name;
        row.appendChild(heading);
        for (const [key, label, min, max, unit] of fields) {
          const field = document.createElement('label');
          const input = document.createElement('input'), output = document.createElement('output');
          input.type = 'range';
          input.id = 'mix-' + part + '-' + key;
          input.setAttribute('aria-label', name + ' ' + label);
          input.min = min;
          input.max = max;
          input.value = v[key];
          const display = () => { output.textContent = (key === 'pan' && v[key] > 0 ? '+' : '') + v[key] + unit; };
          display();
          input.oninput = () => { v[key] = +input.value; display(); onChange(); };
          field.append(label, output, input);
          row.append(field);
        }
        const solo = document.createElement('button');
        solo.type = 'button';
        solo.className = 'ghost small';
        solo.textContent = '솔로';
        solo.setAttribute('aria-label', name + ' 솔로');
        solo.setAttribute('aria-pressed', v.solo);
        solo.onclick = () => {
          v.solo = !v.solo;
          if (v.solo) v.on = cb.checked = true;
          solo.setAttribute('aria-pressed', v.solo);
          onChange();
        };
        row.append(solo);
        el.appendChild(row);
      }
    }
    function muted() {
      const solo = visible.some(part => mix[part].solo && mix[part].on);
      return Object.fromEntries(visible.map(part => [part, !mix[part].on || (solo && !mix[part].solo)]));
    }
    return {
      draw, muted,
      get value() { return mix; },
      set(value, arr) { mix = value; if (arr) { draw(arr); onChange(); } },
    };
  }
  JZ.createMixer = createMixer;
})(window);
