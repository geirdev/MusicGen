// 한 파일에 한 워커. 취소와 완료 시 모델, 텐서, 중간 프레임을 모두 해제한다.
const BP_URL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/+esm';
const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/model/model.json';
self.onmessage = async ({ data }) => {
  try {
    const lib = await import(BP_URL);
    const model = new lib.BasicPitch(MODEL_URL);
    const frames = [], onsets = [];
    await model.evaluateModel(data, (f, o) => {
      frames.push(...f);
      onsets.push(...o);
    }, p => self.postMessage({ p }));
    // 출력 모델은 음높이와 시작·길이·강도만 사용한다.
    const notes = lib.noteFramesToTime(lib.outputToNotesPoly(frames, onsets, 0.45, 0.3, 8, true, null, null, true));
    self.postMessage({ notes });
  } catch (e) {
    self.postMessage({ error: '변환 모델을 실행하지 못했습니다. 인터넷 연결을 확인해 주세요.' });
  }
};
