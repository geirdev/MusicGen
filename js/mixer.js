(function (root) {
  const JZ = root.JZ;
  const names = { melody: '멜로디', comp: '컴핑', bass: '베이스', drums: '드럼' };
  function createMixer(el, onChange) {
    const checks = [...document.querySelectorAll('#parts input')];
    let mix = JZ.defaultMix();
    const fields = [
      ['db', '음량', -36, 12, ' dB'], ['pan', '좌우', -100, 100, ''], ['reverb', '리버브', 0, 200, '%'],
    ];
    function draw(mode) {
      el.replaceChildren();
      for (const cb of checks) {
        const part = cb.value, v = mix[part];
        cb.checked = v.on;
        const name = mode === 'piano' ? { melody: '오른손', comp: '왼손' }[part] : names[part];
        if (!name) continue;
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
    function muted(mode) {
      const visible = checks.filter(cb => mode === 'band' || ['melody', 'comp'].includes(cb.value));
      const solo = visible.some(cb => mix[cb.value].solo && cb.checked);
      return Object.fromEntries(checks.map(cb => [cb.value, !cb.checked || (solo && !mix[cb.value].solo)]));
    }
    for (const cb of checks) cb.addEventListener('change', () => { mix[cb.value].on = cb.checked; });
    return {
      draw, muted,
      get value() { return mix; },
      set(value, mode) { mix = value; draw(mode); onChange(); },
    };
  }
  JZ.createMixer = createMixer;
})(window);
