// 렌더 중 Tone의 전역 컨텍스트를 교체하므로 재생과 다른 창에서 실행한다.
// 취소 시 작업 창과 해당 Tone 타이머를 함께 버려 다음 재생에 영향을 주지 않는다.
(function (root) {
  const JZ = root.JZ;
  JZ.renderFile = async function (arr, options) {
    const { kind, signal, onProgress, onStatus } = options;
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = '오디오 렌더링';
    const ready = new Promise(resolve => { frame.onload = resolve; });
    frame.srcdoc = '<!doctype html><script src="vendor/Tone.js"></script>'
      + '<script src="js/eq.js"></script><script src="js/studio.js"></script>'
      + '<script src="js/player.js"></script><script src="js/encode.js"></script>';
    const render = async () => {
      document.body.appendChild(frame);
      await ready;
      signal.throwIfAborted();
      const api = frame.contentWindow.JZ;
      const player = new api.Player();
      player.setSoundSet(options.setKey);
      // 스튜디오의 디코딩된 AudioBuffer만 공유하고 재생 노드는 렌더 창에 새로 만든다.
      for (const [key, buffer] of Object.entries(options.buffers || {})) {
        if (key.startsWith('studio/')) player.bankMaps[key] = buffer;
      }
      player.setEQ(options.eq);
      if (options.mix) player.setMix(options.mix, options.muted);
      const buf = await player.render(arr, {
        muted: options.muted, onStatus,
        onProgress: p => onProgress(p * (kind === 'mp3' ? 0.75 : 0.95), '소리를 만드는 중…'),
      });
      signal.throwIfAborted();
      if (kind === 'mp3') {
        return api.encodeMp3(buf, 192, p => onProgress(0.75 + 0.25 * p, 'MP3로 압축하는 중…'));
      }
      onProgress(0.97, '파일로 묶는 중…');
      await new Promise(r => setTimeout(r, 30));
      signal.throwIfAborted();
      return api.encodeWav(buf);
    };
    let abort;
    const cancelled = new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
    });
    try {
      signal.throwIfAborted();
      const result = await Promise.race([render(), cancelled]);
      // 프레임을 닫은 뒤에도 arrayBuffer()와 다운로드가 작동하도록 부모 창의 Blob으로 넘긴다.
      return new Blob([result], { type: result.type });
    } finally {
      signal.removeEventListener('abort', abort);
      frame.remove();
    }
  };
})(window);
