// 기보용 음표는 연주 타이밍 보정 전의 박을 쓴다. 양손을 같은 피아노의 두 보표로 기록한다.
(function (root) {
  const JZ = root.JZ;
  const xml = text => String(text).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const durations = [
    [16, 'whole'], [12, 'half', true], [8, 'half'], [6, 'quarter', true],
    [4, 'quarter'], [3, 'eighth', true], [2, 'eighth'], [1, '16th'],
  ];

  function pitchXml(n, key) {
    const name = JZ.noteName(n, JZ.spelling(key));
    const alter = name.length > 1 ? '<alter>' + (name[1] === '#' ? 1 : -1) + '</alter>' : '';
    return '<pitch><step>' + name[0] + '</step>' + alter + '<octave>' + (Math.floor(n / 12) - 1) + '</octave></pitch>';
  }

  // 각 시점의 시작·종료를 모아 화음을 만들고, 다른 성부의 길이가 달라도 붙임줄로 이어 준다.
  function eventsFor(notes, part, end, start = 0, pageEnd = end) {
    const events = new Map();
    function event(t) {
      if (!events.has(t)) events.set(t, { starts: [], stops: [] });
      return events.get(t);
    }
    for (const n of notes) {
      if (n.part !== part) continue;
      const from = Math.min(end - 1, Math.round(n.start * 4));
      const to = Math.min(end, Math.max(from + 1, Math.round((n.start + n.dur) * 4)));
      if (to <= start || from >= pageEnd) continue;
      const note = { pitch: n.pitch, from: Math.max(start, from), to };
      event(note.from).starts.push(note);
      event(to).stops.push(note);
    }
    return events;
  }

  // MusicXML과 화면 악보가 동일한 음 길이, 쉼표, 붙임줄을 사용한다.
  function* segments(events, start, end, active) {
    for (let t = start; t < end;) {
      const change = events.get(t);
      if (change) {
        for (const n of change.stops) if (active.get(n.pitch) === n) active.delete(n.pitch);
        for (const n of change.starts) active.set(n.pitch, n);
      }
      let next = t + 1;
      while (next < end && !events.has(next)) next++;
      const [len, type, dot] = durations.find(([d]) => d <= next - t);
      const chord = active.size ? [...active.values()].sort((a, b) => a.pitch - b.pitch) : [null];
      const tied = n => n.to > t + len && !events.get(t + len)?.starts.some(x => x.pitch === n.pitch);
      yield { t, len, type, dot, chord, tied };
      t += len;
    }
  }

  function writeStaff(events, staff, start, end, key, active) {
    let text = '';
    for (const { t, len, type, dot, chord, tied } of segments(events, start, end, active)) {
      chord.forEach((n, i) => {
        const ties = [];
        if (n && n.from < t) ties.push('stop');
        if (n && tied(n)) ties.push('start');
        text += '<note>' + (i ? '<chord/>' : '') + (n ? pitchXml(n.pitch, key) : '<rest/>');
        text += '<duration>' + len + '</duration>';
        for (const k of ties) text += '<tie type="' + k + '"/>';
        text += '<voice>' + staff + '</voice><type>' + type + '</type>' + (dot ? '<dot/>' : '') + '<staff>' + staff + '</staff>';
        if (ties.length) text += '<notations>' + ties.map(k => '<tied type="' + k + '"/>').join('') + '</notations>';
        text += '</note>';
      });
    }
    return text;
  }

  function keyFifths(key) {
    return [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5][JZ.mod12(key.tonic + (key.mode === 'minor' ? 3 : 0))];
  }

  function exportMusicXML(arr, muted = {}) {
    if (!arr.piano) throw new Error('피아노 솔로에서 악보를 저장할 수 있습니다.');
    const score = arr.score;
    const bar = arr.meter * 4;
    const end = Math.ceil(score.total / arr.meter) * bar;
    const hands = ['melody', 'comp'].map(part => eventsFor(muted[part] ? [] : score.notes, part, end));
    const active = [new Map(), new Map()];
    const fifths = keyFifths(arr.key);
    let out = '<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0">';
    out += '<work><work-title>' + xml(arr.name) + '</work-title></work>';
    out += '<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">';
    let pedalIndex = 0;
    for (let t = 0; t < end; t += bar) {
      out += '\n<measure number="' + (t / bar + 1) + '">';
      if (!t) {
        out += '<attributes><divisions>4</divisions><key><fifths>' + fifths + '</fifths><mode>' + arr.key.mode + '</mode></key>';
        out += '<time><beats>' + arr.meter + '</beats><beat-type>4</beat-type></time><staves>2</staves>';
        out += '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>';
        out += '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>' + arr.bpm + '</per-minute></metronome></direction-type><sound tempo="' + arr.bpm + '"/></direction>';
      }
      while (pedalIndex < score.pedal.length) {
        const p = score.pedal[pedalIndex];
        const tick = Math.min(end - 1, Math.round(p.beat * 4));
        if (tick >= t + bar) break;
        out += '<direction placement="below"><direction-type><pedal type="' + (p.value ? 'start' : 'stop')
          + '" line="yes"/></direction-type><offset>' + (tick - t) + '</offset><staff>2</staff></direction>';
        pedalIndex++;
      }
      out += writeStaff(hands[0], 1, t, t + bar, arr.key, active[0]);
      out += '<backup><duration>' + bar + '</duration></backup>';
      out += writeStaff(hands[1], 2, t, t + bar, arr.key, active[1]);
      out += '</measure>';
    }
    return out + '</part></score-partwise>';
  }
  JZ.scoreGrid = { eventsFor, segments, keyFifths };
  JZ.exportMusicXML = exportMusicXML;
})(typeof window !== 'undefined' ? window : globalThis);
