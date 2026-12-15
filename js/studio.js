// 스튜디오 세트. 음표마다 타건 강도와 녹음 테이크를 정한 뒤 재생과 파일 저장에서 함께 쓴다.
(function (root) {
  const JZ = root.JZ;
  const layers = [3, 6, 8, 10, 12, 15];
  const kit = {
    ride: [0.48, 0.69], kick: [0.36, 0.72], snare: [0.36, 0.62], rim: [0.38, 0.68],
    hat: [0.4, 0.65], pedal: [0.51], ohat: [0.55], crash: [0.77],
  };
  const anchor = (pitch, lo, hi) => Math.max(lo, Math.min(hi, Math.round(pitch / 3) * 3));
  const rate = (pitch, key) => 2 ** ((pitch - key) / 12);

  // 마디 이동이나 파트 음소거로 테이크 순서가 달라지지 않도록 필터링 전에 배정한다.
  function score(notes, sound, piano) {
    const counts = new Map();
    function take(key, count) {
      const index = counts.get(key) || 0;
      counts.set(key, (index + 1) % count);
      return index;
    }
    return notes.map(n => {
      const v = n.vel;
      if (n.voice && (n.voice.key !== 'studio' || n.voice.bank)) return n;
      if (n.part === 'drums' || n.voice?.kit) {
        const drum = n.drum === 'hat' && n.pitch === 44 ? 'pedal' : n.drum;
        if (!kit[drum]) return n;
        const layer = kit[drum].filter(threshold => v >= threshold).length;
        const id = drum + '-' + layer;
        return { ...n, sample: { voice: 'kit', key: 'studio/kit/' + id + '-' + take(id, 3), rate: 1 } };
      }
      const snd = n.voice ? n.voice.alias : piano || n.part === 'original' ? 'piano'
        : sound[n.part === 'melody' ? 'lead' : n.part];
      if (snd === 'piano') {
        const key = anchor(n.pitch, 21, 108);
        const layer = layers[[0.34, 0.47, 0.59, 0.71, 0.83].filter(threshold => v >= threshold).length];
        return { ...n, sample: {
          voice: 'c5', key: 'studio/c5/' + key + '-' + layer, rate: rate(n.pitch, key),
          tail: key <= 87 ? 'studio/release/' + key : null,
        } };
      }
      if (snd === 'upright') {
        const key = anchor(n.pitch, 27, 57);
        const id = key + '-' + (v < 0.76 ? 2 : 3);
        return { ...n, sample: { voice: 'bass', key: 'studio/bass/' + id + '-' + (1 + take(id, 2)), rate: rate(n.pitch, key) } };
      }
      return n;
    });
  }

  function instrument(bus, buffers, live) {
    const context = Tone.getContext();
    const active = new Map();
    // 같은 음의 다음 타건이 앞 음의 감쇠를 끊지 않도록 음마다 소스와 엔벌로프를 둔다.
    function play(buffer, at, speed, gain, length, release, elapsed = 0) {
      const offset = elapsed * speed;
      if (!buffer || offset >= buffer.duration) return;
      const src = context.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = speed;
      const amp = context.createGain();
      Tone.connect(amp, bus);
      src.connect(amp);
      // 정지할 때 아직 시작하지 않은 타건과 건반 잔향의 예약을 취소해도 무음으로 남긴다.
      amp.gain.value = 0;
      amp.gain.setValueAtTime(offset ? 0 : gain, at);
      if (offset) {
        amp.gain.linearRampToValueAtTime(gain, at + Math.min(0.008, length));
      }
      src.start(at, offset);
      if (release) {
        amp.gain.setValueAtTime(gain, at + length);
        amp.gain.exponentialRampToValueAtTime(0.00001, at + length + release);
        src.stop(at + length + release);
      }
      if (live) active.set(src, amp);
      src.onended = () => {
        src.disconnect();
        active.delete(src);
        amp.disconnect();
      };
    }

    return {
      trigger(n, time, dur, elapsed = 0) {
        const { key, voice, rate, tail } = n.sample;
        const start = live ? Math.max(time, context.currentTime) : time;
        const v = n.vel;
        if (voice === 'kit') {
          // 심벌은 음표 길이와 무관하게 실제 잔향까지 울린다.
          play(buffers[key], start, rate, v);
        } else if (voice === 'bass') {
          play(buffers[key], start, rate, v ** 1.3, dur, 0.25, elapsed);
        } else {
          const gain = v ** 1.5;
          // 높은 음역은 댐퍼가 없어 건반을 뗀 뒤에도 더 오래 울린다.
          const release = n.pitch >= 88 ? 2.1 : 0.4 + Math.max(0, 64 - n.pitch) * 0.01;
          play(buffers[key], start, rate, gain, dur, release, elapsed);
          if (tail) play(buffers[tail], start + dur, rate, 0.65 * gain * Math.exp(-0.8 * (dur + elapsed)));
        }
      },
      releaseAll() {
        const now = context.currentTime;
        for (const [src, amp] of active) {
          if (amp.gain.cancelAndHoldAtTime) amp.gain.cancelAndHoldAtTime(now);
          else amp.gain.cancelScheduledValues(now);
          amp.gain.setTargetAtTime(0, now, 0.008);
          src.stop(now + 0.04);
        }
        active.clear();
      },
    };
  }

  JZ.studio = { score, instrument };
})(typeof window !== 'undefined' ? window : globalThis);
