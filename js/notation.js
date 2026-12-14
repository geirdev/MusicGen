// MusicXML과 같은 16분음표 격자에서 현재 페이지의 ABC 악보만 만든다.
(function (root) {
  const JZ = root.JZ;
  const { eventsFor, segments, keyFifths } = JZ.scoreGrid;
  function pitchWriter(key) {
    const names = JZ.spelling(key);
    const fifths = keyFifths(key);
    const signature = (fifths < 0 ? 'BEADGCF' : 'FCGDAEB').slice(0, Math.abs(fifths));
    const altered = new Map();
    return pitch => {
      const [letter, accidental] = names[pitch % 12];
      const octave = Math.floor(pitch / 12) - 5;
      const note = octave > 0 ? letter.toLowerCase() + "'".repeat(octave - 1) : letter + ','.repeat(-octave);
      const value = accidental === '#' ? '^' : accidental === 'b' ? '_' : '=';
      const initial = signature.includes(letter) ? (fifths < 0 ? '_' : '^') : '=';
      const previous = altered.get(note) || initial;
      altered.set(note, value);
      return (previous === value ? '' : value) + note;
    };
  }

  function measure(arr, part, from, labels) {
    const pitch = pitchWriter(arr.key);
    let text = '';
    for (const { t, len, chord, tied } of segments(part.events, from, from + arr.meter * 4, part.active)) {
      if (t % 4 === 0) text += ' ';
      if (labels?.has(t)) text += '"' + labels.get(t) + '"';
      if (!chord[0]) text += 'z' + len;
      else if (chord.length === 1) text += pitch(chord[0].pitch) + len + (tied(chord[0]) ? '-' : '');
      else text += '[' + chord.map(n => pitch(n.pitch) + (tied(n) ? '-' : '')).join('') + ']' + len;
    }
    return text + ' |';
  }

  // 악보를 쉽게 읽는 옵션. 같은 손으로 다음 건반을 누를 때 앞 화음의 잔음을 끊어 표시한다.
  // 실제 연주와 MusicXML에 쓰이는 원본 음 길이는 변경하지 않는다.
  const reduced = new WeakMap();
  function reduceOverlap(notes) {
    if (reduced.has(notes)) return reduced.get(notes);
    const out = [];
    for (const part of ['melody', 'comp']) {
      const hand = notes.filter(n => n.part === part).sort((a, b) => a.start - b.start);
      for (let i = 0; i < hand.length;) {
        const start = Math.round(hand[i].start * 4);
        let j = i, stop = start + 1;
        while (j < hand.length && Math.round(hand[j].start * 4) === start) {
          stop = Math.max(stop, Math.round((hand[j].start + hand[j].dur) * 4));
          j++;
        }
        if (j < hand.length) stop = Math.min(stop, Math.round(hand[j].start * 4));
        for (; i < j; i++) out.push({ part, pitch: hand[i].pitch, start: start / 4, dur: (stop - start) / 4 });
      }
    }
    reduced.set(notes, out);
    return out;
  }

  function notationPage(arr, first, count, columns, simplify = false) {
    const { key, score, meter, piano } = arr;
    const bars = Math.ceil(score.total / meter);
    const last = Math.min(first + count, bars);
    const bar = meter * 4;
    const labels = new Map();
    const notes = simplify && piano ? reduceOverlap(score.notes) : score.notes;
    const hands = (piano ? ['melody', 'comp'] : ['melody']).map(part => ({
      active: new Map(), events: eventsFor(notes, part, bars * bar, first * bar, last * bar),
    }));
    // 화음이 바뀌는 지점에서 지속음과 쉼표도 나눠 코드 위치를 맞춘다.
    for (const c of score.chords || arr.chords) {
      const t = Math.round(c.start * 4);
      if (t < first * bar || t >= last * bar) continue;
      // ABC에서 일반 슬래시는 베이스음 표시에 쓰이므로 6/9는 분수 기호로 쓴다.
      labels.set(t, c.symbol.replace('6/9', '6∕9'));
      if (!hands[0].events.has(t)) hands[0].events.set(t, { starts: [], stops: [] });
    }
    const lines = ['X:1', 'M:' + meter + '/4', 'L:1/16'];
    if (piano) lines.push('%%score { R | L }', 'V:R clef=treble', 'V:L clef=bass');
    lines.push('K:' + JZ.spelling(key)[key.tonic] + (key.mode === 'minor' ? 'm' : ''));
    for (let i = first; i < last; i += columns) {
      hands.forEach((hand, index) => {
        let line = piano ? (index ? '[V:L]' : '[V:R]') : '';
        for (let b = i; b < Math.min(last, i + columns); b++) {
          line += measure(arr, hand, b * bar, index ? null : labels);
        }
        lines.push(line);
      });
    }
    return lines.join('\n');
  }

  function startBeat(arr, bar) {
    return arr.score.barBeats?.[bar] ?? bar * arr.meter;
  }

  // 피아노 엔딩의 점진적인 감속을 반영한 연주 시각으로 마디를 찾는다.
  function scoreBar(arr, beat) {
    let left = 0, right = Math.ceil(arr.score.total / arr.meter);
    while (right - left > 1) {
      const m = (left + right) >>> 1;
      if (startBeat(arr, m) <= beat) left = m;
      else right = m;
    }
    return left;
  }

  JZ.notation = { notationPage, startBeat, scoreBar };
})(typeof window !== 'undefined' ? window : globalThis);
