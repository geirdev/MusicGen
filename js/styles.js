// 편곡 스타일 정의: 템포·필·화성 색깔·멜로디 꾸밈·반주/베이스/드럼 패턴·악기.
// 패턴의 위치는 마디 안의 박(곧은 박자 기준), 스윙은 나중에 한꺼번에 입힌다.
(function (root) {
  const JZ = (root.JZ = root.JZ || {});

  // 8분·16분 하이햇 줄
  const E8 = (on, off, beats = 4) => Array.from({ length: beats * 2 }, (_, i) => [i / 2, i % 2 ? off : on]);
  const E16 = (on, off, beats = 4) => Array.from({ length: beats * 4 }, (_, i) => [i / 4, i % 4 === 0 ? on : i % 2 === 0 ? (on + off) / 2 : off]);

  // ---------- 컴핑 패턴 ----------
  // hits: [위치, 길이, 다음코드 당겨치기?]  arp: 분산화음  top3: 위 세 음만
  const COMP = {
    poprock: {
      vel: 0.52,
      full4: [
        { w: 3, hits: [[0, 1.4], [1.5, 0.4], [2, 1.3], [3.5, 0.4, 1]] },
        { w: 2, hits: [[0, 0.8], [1, 0.4], [1.5, 0.8], [2.5, 0.4], [3, 0.8]] },
      ],
      half4: [{ w: 1, hits: [[0, 1.3], [1.5, 0.4]] }],
      full3: [{ w: 1, hits: [[0, 0.9], [1, 0.4], [1.5, 0.4], [2, 0.9]] }],
    },
    reggae: {
      top3: true, vel: 0.56,
      full4: [{ w: 1, hits: [[0.5, 0.17], [1.5, 0.17], [2.5, 0.17], [3.5, 0.17]] }],
      half4: [{ w: 1, hits: [[0.5, 0.17], [1.5, 0.17]] }],
      full3: [{ w: 1, hits: [[0.5, 0.17], [1.5, 0.17], [2.5, 0.17]] }],
    },
    swing: {
      dens: true,
      full4: [
        { w: 3, hits: [[0, 0.9], [1.5, 0.45]] }, // 찰스턴
        { w: 2, hits: [[0.5, 0.4], [2, 0.9]] },
        { w: 2, hits: [[1.5, 0.45], [3.5, 0.45, 1]] },
        { w: 1.5, hits: [[0, 1.8], [2.5, 0.4]] },
        { w: 1.5, hits: [[1, 0.45], [2.5, 0.45], [3.5, 0.4, 1]] },
        { w: 1, hits: [[0, 3.6]] },
        { w: 1.5, hits: [[0.5, 0.4], [1.5, 0.4], [3, 0.8]] },
        { w: 1, hits: [[3.5, 0.45, 1]] },
        { w: 1.2, hits: [[1, 0.45], [3, 0.45]] },
      ],
      half4: [
        { w: 3, hits: [[0, 0.9]] },
        { w: 2, hits: [[0.5, 0.45]] },
        { w: 1.5, hits: [[0, 0.45], [1, 0.45]] },
        { w: 1.2, hits: [[1.5, 0.4, 1]] },
      ],
      full3: [
        { w: 3, hits: [[1, 0.45], [2, 0.45]] }, // 재즈 왈츠
        { w: 2, hits: [[0, 0.9], [1.5, 0.4]] },
        { w: 2, hits: [[0.5, 0.4], [2, 0.8]] },
        { w: 1.2, hits: [[0, 2.6]] },
        { w: 1.5, hits: [[1.5, 0.4], [2.5, 0.4, 1]] },
      ],
    },
    bebop: {
      dens: true,
      full4: [
        { w: 3, hits: [[1.5, 0.3], [3.5, 0.3, 1]] },
        { w: 2, hits: [[0.5, 0.3], [2.5, 0.3]] },
        { w: 2, hits: [[1, 0.3], [2.5, 0.3]] },
        { w: 1.5, hits: [[3.5, 0.3, 1]] },
        { w: 1.5, hits: [[0, 0.3], [1.5, 0.3]] },
        { w: 1, hits: [[0.5, 0.3], [1.5, 0.3], [2.5, 0.3], [3.5, 0.3, 1]] },
      ],
      half4: [{ w: 2, hits: [[0.5, 0.3]] }, { w: 2, hits: [[0, 0.3]] }, { w: 1.5, hits: [[1.5, 0.3, 1]] }],
      full3: [{ w: 2, hits: [[1, 0.3], [2, 0.3]] }, { w: 2, hits: [[0.5, 0.3], [2, 0.3]] }, { w: 1, hits: [[1.5, 0.3], [2.5, 0.3, 1]] }],
    },
    ballad: {
      vel: 0.4,
      full4: [
        { w: 3, hits: [[0, 3.8]] },
        { w: 2, hits: [[0, 1.9], [2, 1.9]] },
        { w: 2.5, arp: true, hits: [[0, 3.8]] },
        { w: 1.5, hits: [[0, 2.4], [2.5, 1.4]] },
      ],
      half4: [{ w: 3, hits: [[0, 1.9]] }, { w: 1.5, arp: true, hits: [[0, 1.9]] }],
      full3: [{ w: 3, hits: [[0, 2.8]] }, { w: 2, arp: true, hits: [[0, 2.8]] }],
    },
    bossa: {
      vel: 0.5,
      // 두 마디 클라베 리듬을 번갈아
      cycle4: [
        [[0, 0.45], [1.5, 0.45], [3, 0.45]],
        [[1, 0.45], [2.5, 0.95]],
      ],
      half4: [{ w: 2, hits: [[0, 0.45], [1.5, 0.45]] }, { w: 2, hits: [[0.5, 0.45], [1.5, 0.4]] }],
      full3: [{ w: 2, hits: [[0, 0.45], [1.5, 0.45]] }, { w: 2, hits: [[1, 0.45], [2, 0.45]] }],
    },
    rnb: {
      vel: 0.42,
      full4: [
        { w: 3, hits: [[0, 3.8]] },
        { w: 2.5, hits: [[0, 1.6], [1.75, 2.1]] },
        { w: 2, hits: [[0, 2.6], [2.75, 0.9], [3.75, 0.25, 1]] },
        { w: 1.5, hits: [[0, 1.4], [1.5, 0.4], [2.5, 1.3]] },
      ],
      half4: [{ w: 3, hits: [[0, 1.9]] }, { w: 1.5, hits: [[0, 1.4], [1.75, 0.25, 1]] }],
      full3: [{ w: 3, hits: [[0, 2.8]] }, { w: 2, hits: [[0, 1.6], [1.75, 1.1]] }],
    },
    lofi: {
      vel: 0.4,
      full4: [
        { w: 4, hits: [[0, 3.8]] },
        { w: 2, hits: [[0, 1.9], [2.5, 1.4]] },
        { w: 1.5, hits: [[0, 2.3], [2.75, 1.1]] },
      ],
      half4: [{ w: 3, hits: [[0, 1.9]] }],
      full3: [{ w: 3, hits: [[0, 2.8]] }],
    },
    funk: {
      vel: 0.5,
      top3: true,
      full4: [
        { w: 3, hits: [[0, 0.2], [0.75, 0.2], [1.5, 0.2], [2.5, 0.2], [3.25, 0.2]] },
        { w: 2.5, hits: [[0.5, 0.2], [1, 0.2], [1.75, 0.2], [2.5, 0.2], [3, 0.2], [3.75, 0.2, 1]] },
        { w: 2, hits: [[0, 0.2], [1.5, 0.2], [2, 0.2], [2.75, 0.2], [3.5, 0.2]] },
      ],
      half4: [{ w: 2, hits: [[0, 0.2], [0.75, 0.2], [1.5, 0.2]] }, { w: 2, hits: [[0.5, 0.2], [1.25, 0.2]] }],
      full3: [{ w: 2, hits: [[0, 0.2], [0.75, 0.2], [1.5, 0.2], [2.25, 0.2]] }],
    },
  };

  // ---------- 베이스 패턴 ----------
  // R 근음, O 옥타브 위, 5 5도, 3 3도, 7 7도, A 다음 근음으로 반음 접근, S 다음 근음으로 음계 접근, X 데드노트
  const BASS = {
    poprock: {
      full4: [
        { w: 3, notes: [[0, 'R', 0.8], [1, 'R', 0.4], [1.5, '5', 0.4], [2, 'R', 0.8], [3, '5', 0.4], [3.5, 'A', 0.4]] },
        { w: 2, notes: [[0, 'R', 1.3], [1.5, 'O', 0.4], [2, 'R', 0.9], [3, 'S', 0.9]] },
      ],
      half4: [{ w: 1, notes: [[0, 'R', 0.8], [1, '5', 0.4], [1.5, 'R', 0.4]] }],
      full3: [{ w: 1, notes: [[0, 'R', 1.3], [1.5, '5', 0.4], [2, 'S', 0.8]] }],
    },
    reggae: {
      full4: [
        { w: 3, notes: [[0, 'R', 1.3], [1.5, '5', 0.4], [2.5, 'R', 0.4], [3, '3', 0.75]] },
        { w: 2, notes: [[0.5, 'R', 0.4], [1, 'R', 0.9], [2.5, '5', 0.4], [3, 'A', 0.4]] },
      ],
      half4: [{ w: 1, notes: [[0, 'R', 0.9], [1.5, '5', 0.4]] }],
      full3: [{ w: 1, notes: [[0, 'R', 1.3], [1.5, '5', 0.4], [2, '3', 0.7]] }],
    },
    ballad: {
      full4: [
        { w: 2, notes: [[0, 'R', 1.9], [2, '5', 1.9]] },
        { w: 2, notes: [[0, 'R', 1.9], [2, 'S', 1.9]] },
        { w: 1.5, notes: [[0, 'R', 3.8]] },
        { w: 1, notes: [[0, 'R', 1.9], [2, '3', 1.4], [3.5, 'A', 0.45]] },
      ],
      half4: [{ w: 1, notes: [[0, 'R', 1.9]] }],
      full3: [{ w: 2, notes: [[0, 'R', 2.8]] }, { w: 1, notes: [[0, 'R', 1.9], [2, 'S', 0.9]] }],
    },
    bossa: {
      full4: [{ w: 1, notes: [[0, 'R', 1.4], [1.5, '5', 0.45], [2, '5', 1.4], [3.5, 'A', 0.45]] }],
      half4: [{ w: 1, notes: [[0, 'R', 1.4], [1.5, '5', 0.45]] }],
      full3: [{ w: 1, notes: [[0, 'R', 1.4], [1.5, '5', 0.45], [2, '5', 0.9]] }],
    },
    rnb: {
      full4: [
        { w: 3, notes: [[0, 'R', 1.2], [1.5, 'R', 0.4], [1.75, 'O', 0.2], [2, '5', 0.9], [3, 'R', 0.4], [3.5, 'A', 0.4]] },
        { w: 2, notes: [[0, 'R', 1.6], [1.75, '5', 0.2], [2, 'R', 0.8], [2.75, '7', 0.2], [3, 'O', 0.4], [3.5, 'A', 0.45]] },
        { w: 2, notes: [[0, 'R', 2.6], [2.75, '5', 0.2], [3, 'R', 0.4], [3.5, 'A', 0.45]] },
        { w: 1.5, notes: [[0, 'R', 0.7], [0.75, 'R', 0.2], [1.5, '3', 0.4], [2, '5', 0.9], [3.25, 'O', 0.2], [3.5, 'A', 0.4]] },
      ],
      half4: [{ w: 2, notes: [[0, 'R', 1.2], [1.5, 'A', 0.4]] }, { w: 2, notes: [[0, 'R', 0.7], [0.75, 'R', 0.2], [1.5, 'A', 0.4]] }],
      full3: [{ w: 1, notes: [[0, 'R', 1.2], [1.5, '5', 0.4], [2, 'R', 0.4], [2.5, 'A', 0.4]] }],
    },
    lofi: {
      full4: [
        { w: 3, notes: [[0, 'R', 1.8], [2.5, 'R', 1.2]] },
        { w: 2, notes: [[0, 'R', 3.4]] },
        { w: 2, notes: [[0, 'R', 1.4], [1.5, '5', 0.4], [2, 'R', 1.4], [3.5, 'S', 0.4]] },
      ],
      half4: [{ w: 1, notes: [[0, 'R', 1.8]] }],
      full3: [{ w: 1, notes: [[0, 'R', 2.6]] }],
    },
    funk: {
      full4: [
        { w: 3, notes: [[0, 'R', 0.2], [0.5, 'O', 0.15], [0.75, 'R', 0.2], [1.5, '7', 0.2], [1.75, 'O', 0.15], [2.25, 'R', 0.2], [2.75, '5', 0.2], [3, 'R', 0.2], [3.5, 'O', 0.15], [3.75, 'A', 0.2]] },
        { w: 2, notes: [[0, 'R', 0.4], [0.75, 'X', 0.1], [1, 'R', 0.2], [1.5, '5', 0.2], [2, 'R', 0.2], [2.25, 'O', 0.15], [2.75, '7', 0.2], [3.25, '5', 0.2], [3.5, 'A', 0.2]] },
        { w: 2, notes: [[0, 'R', 0.6], [0.75, 'R', 0.2], [1.25, 'X', 0.1], [1.5, 'O', 0.2], [2.5, 'R', 0.2], [3, '7', 0.2], [3.5, 'O', 0.15], [3.75, 'A', 0.2]] },
      ],
      half4: [{ w: 1, notes: [[0, 'R', 0.2], [0.5, 'O', 0.15], [0.75, 'R', 0.2], [1.5, 'A', 0.2]] }],
      full3: [{ w: 1, notes: [[0, 'R', 0.3], [0.75, 'R', 0.2], [1.5, 'O', 0.2], [2, '5', 0.2], [2.5, 'A', 0.2]] }],
    },
  };

  // ---------- 드럼 패턴 ----------
  // 마디별 변형: { 악기: [[위치, 세기, (길이)]] }
  const DRUMS = {
    poprock: {
      fill: 'snare16',
      bars4: [
        { kick: [[0, 0.82], [1.5, 0.52], [2, 0.74]], snare: [[1, 0.87], [3, 0.92]], hat: E8(0.54, 0.32) },
        { kick: [[0, 0.85], [0.5, 0.46], [2, 0.74], [2.5, 0.6]], snare: [[1, 0.87], [3, 0.92]], hat: E8(0.5, 0.32), ohat: [[3.5, 0.46]] },
      ],
      bars3: [{ kick: [[0, 0.82], [1.5, 0.5]], snare: [[2, 0.84]], hat: E8(0.5, 0.32, 3) }],
    },
    reggae: {
      fill: 'soft', crash: 0.52,
      bars4: [{ kick: [[2, 0.83]], rim: [[2, 0.84]], hat: E8(0.24, 0.48) }],
      bars3: [{ kick: [[1, 0.78]], rim: [[1, 0.77]], hat: E8(0.24, 0.48, 3) }],
    },
    ballad: {
      fill: 'none',
      crash: 0.45,
      bars4: [{ brush: [[0, 0.28, 0.95], [1, 0.4, 0.95], [2, 0.28, 0.95], [3, 0.4, 0.95]], hat: [[1, 0.28], [3, 0.28]], kick: [[0, 0.14]] }],
      bars3: [{ brush: [[0, 0.32, 0.95], [1, 0.26, 0.95], [2, 0.3, 0.95]], hat: [[1, 0.25], [2, 0.25]], kick: [[0, 0.14]] }],
    },
    bossa: {
      fill: 'soft',
      crash: 0.6,
      cycle: true,
      bars4: [
        { hat: E8(0.42, 0.3), rim: [[0, 0.6], [1.5, 0.6], [3, 0.6]], kick: [[0, 0.55], [1.5, 0.35], [2, 0.55], [3.5, 0.35]] },
        { hat: E8(0.42, 0.3), rim: [[1, 0.6], [2.5, 0.6]], kick: [[0, 0.55], [1.5, 0.35], [2, 0.55], [3.5, 0.35]] },
      ],
      bars3: [
        { hat: E8(0.42, 0.3, 3), rim: [[0, 0.6], [1.5, 0.6]], kick: [[0, 0.55], [1.5, 0.35], [2, 0.4]] },
        { hat: E8(0.42, 0.3, 3), rim: [[1, 0.6], [2.5, 0.6]], kick: [[0, 0.55], [1.5, 0.35], [2, 0.4]] },
      ],
    },
    rnb: {
      fill: 'snare16',
      crash: 0.7,
      bars4: [
        { kick: [[0, 0.85], [1.75, 0.6], [2.5, 0.75]], snare: [[1, 0.8], [3, 0.85]], hat: E8(0.5, 0.34) },
        { kick: [[0, 0.85], [0.75, 0.55], [2.25, 0.6], [2.5, 0.75]], snare: [[1, 0.8], [3, 0.85], [3.75, 0.18]], hat: E8(0.5, 0.34), ohat: [[3.5, 0.4]] },
        { kick: [[0, 0.85], [2.5, 0.7], [2.75, 0.55]], snare: [[1, 0.8], [3, 0.85], [1.75, 0.15]], hat: E16(0.46, 0.2) },
      ],
      bars3: [{ kick: [[0, 0.85], [2.5, 0.5]], snare: [[1.5, 0.8]], hat: E8(0.48, 0.32, 3) }],
    },
    lofi: {
      fill: 'none',
      crash: 0.5,
      laidBack: 0.035,
      pops: true,
      bars4: [
        { kick: [[0, 0.9], [1.5, 0.5], [2.5, 0.8]], snare: [[1, 0.72], [3, 0.78]], hat: E8(0.42, 0.28) },
        { kick: [[0, 0.9], [0.75, 0.45], [2.5, 0.8], [2.75, 0.4]], snare: [[1, 0.72], [3, 0.78]], hat: E8(0.42, 0.28) },
      ],
      bars3: [{ kick: [[0, 0.9], [2.5, 0.5]], snare: [[1.5, 0.75]], hat: E8(0.42, 0.28, 3) }],
    },
    funk: {
      fill: 'snare16',
      crash: 0.75,
      bars4: [
        { kick: [[0, 0.9], [0.75, 0.6], [2.5, 0.8], [3.25, 0.5]], snare: [[1, 0.85], [3, 0.9], [1.75, 0.16], [2.25, 0.14], [3.75, 0.18]], hat: E16(0.5, 0.24), ohat: [[3.5, 0.42]] },
        { kick: [[0, 0.9], [1.5, 0.6], [1.75, 0.5], [2.5, 0.8]], snare: [[1, 0.85], [3, 0.9], [0.75, 0.14], [2.75, 0.17]], hat: E16(0.5, 0.24) },
      ],
      bars3: [{ kick: [[0, 0.9], [0.75, 0.55], [2.5, 0.6]], snare: [[1.5, 0.85], [2.25, 0.16]], hat: E16(0.48, 0.24, 3) }],
    },
  };

  // ---------- 스타일 ----------
  // halfTime: 빠른 원곡을 절반 박 단위(하프타임 필)로 받아도 되는 스타일
  // palette: 레코드 재킷처럼 스타일마다 다른 화면 색 (sleeve 배경, deep 패널, accent 강조, bass 베이스 음표)
  // feel: 스윙을 입힐 단위 (0.5 = 8분, 0.25 = 16분)
  // orn: 테마 변주 확률 (antic 당겨치기, enclose 에워싸기, approach 반음 접근, blue 블루노트, fill 긴 음 필인, turn 턴, respond 빈자리 응답)
  const JAZZ_ORN = { antic: 0.38, antUnit: 0.5, delay: 0.12, enclose: 0.18, approach: 0.28, blue: 0.3, fill: 0.5, fillUnit: 0.5, turn: 0.07, respond: 0.45, staccato: 0, penta: false };

  const STYLES = {
    swing: {
      palette: { sleeve: '#17305A', deep: '#10213F', accent: '#F0B429', bass: '#EC6B4F' },
      name: '스윙', blurb: '미디엄 스윙 트리오', tempo: [96, 184], swing: 0.6, feel: 0.5, harmony: 'tension', form: 'solo',
      intro: 'turnaround', comp: 'swing', bass: 'jazz', drums: 'swing', busy: 1,
      orn: JAZZ_ORN,
      solo: {},
      sound: { lead: 'piano', comp: 'piano', bass: 'upright' },
    },
    bebop: {
      palette: { sleeve: '#6E1E1A', deep: '#4A1210', accent: '#86D3E3', bass: '#F2A65A' },
      name: '비밥', blurb: '빠른 스윙, 촘촘한 솔로', tempo: [196, 260], swing: 0.55, feel: 0.5, harmony: 'reharm', form: 'solo',
      intro: 'turnaround', comp: 'bebop', bass: 'walk', drums: 'swing', busy: 1.6,
      color: {
        domRes: [['alt', 'dom7b9', 'dom13'], [0.4, 0.3, 0.3]],
        min: [['m7', 'm9'], [0.5, 0.5]],
      },
      orn: { ...JAZZ_ORN, antic: 0.3, enclose: 0.32, approach: 0.4, fill: 0.75, turn: 0.12, respond: 0.6 },
      solo: { weights: { eighths: 6, triplet: 1.6, run: 2, enclose: 1.6, quarter: 0.6, syncop: 0.5 }, rest: 0.6 },
      sound: { lead: 'piano', comp: 'piano', bass: 'upright' },
    },
    ballad: {
      palette: { sleeve: '#2B2440', deep: '#1C1730', accent: '#E9A6BA', bass: '#9DD3C8' },
      name: '발라드', blurb: '느린 템포, 브러시', tempo: [54, 76], swing: 0.45, feel: 0.5, harmony: 'tension', form: 'head',
      intro: 'turnaround', comp: 'ballad', bass: 'ballad', drums: 'ballad',
      color: {
        maj: [['maj9', '69'], [0.6, 0.4]],
        min: [['m9', 'm11'], [0.6, 0.4]],
        domRes: [['dom13', 'dom7b9'], [0.6, 0.4]],
      },
      orn: { ...JAZZ_ORN, antic: 0.14, delay: 0.2, approach: 0.18, blue: 0.18, fill: 0.7, turn: 0.14, respond: 0.7 },
      solo: { weights: { eighths: 2, quarter: 2.4, syncop: 1.6, arp: 2.2, triplet: 0.8 }, rest: 1.4 },
      sound: { lead: 'piano', comp: 'piano', bass: 'upright' },
    },
    bossa: {
      palette: { sleeve: '#0F4D3F', deep: '#09362C', accent: '#F3C744', bass: '#F08A5D' },
      name: '보사노바', blurb: '곧은 8분, 클라베 리듬', tempo: [118, 150], swing: 0, feel: 0.5, harmony: 'tension', form: 'solo',
      intro: 'turnaround', comp: 'bossa', bass: 'bossa', drums: 'bossa',
      color: {
        maj: [['maj7', '69', 'maj9'], [0.4, 0.3, 0.3]],
        min: [['m7', 'm9'], [0.5, 0.5]],
        domRes: [['dom13', 'dom9'], [0.6, 0.4]],
        dom: [['dom13', 'dom9'], [0.5, 0.5]],
      },
      orn: { ...JAZZ_ORN, antic: 0.5, delay: 0.05, enclose: 0.05, approach: 0.1, blue: 0, fill: 0.3, turn: 0, respond: 0.3 },
      solo: { weights: { triplet: 0, eighths: 4, quarter: 1.6, syncop: 1.4 }, noBlue: true },
      sound: { lead: 'piano', comp: 'nylon', bass: 'upright' },
    },
    rnb: {
      halfTime: true,
      palette: { sleeve: '#3B1E4F', deep: '#261238', accent: '#E8B86F', bass: '#F07C8C' },
      name: 'R&B', blurb: '로즈 피아노, 백비트', tempo: [70, 98], swing: 0.18, feel: 0.25, harmony: 'tension', form: 'solo',
      intro: 'vamp', comp: 'rnb', bass: 'rnb', drums: 'rnb',
      color: {
        maj: [['maj9', 'add9', '69'], [0.5, 0.25, 0.25]],
        min: [['m9', 'm11'], [0.5, 0.5]],
        tonicMin: [['m9', 'm11'], [0.6, 0.4]],
        domRes: [['sus', 'dom13', 'dom9'], [0.45, 0.35, 0.2]],
        dom: [['sus', 'dom13'], [0.5, 0.5]],
      },
      orn: { ...JAZZ_ORN, antic: 0.4, antUnit: 0.25, enclose: 0.06, approach: 0.12, blue: 0.45, fill: 0.6, fillUnit: 0.25, turn: 0.1, respond: 0.4, penta: true },
      solo: { weights: { run16: 2.4, eighths: 2, triplet: 0.6, quarter: 1.4, syncop: 1.4, enclose: 0.3 }, penta: true, rest: 1.2 },
      sound: { lead: 'rhodes', comp: 'rhodes', bass: 'electric' },
    },
    lofi: {
      halfTime: true,
      palette: { sleeve: '#2E4756', deep: '#20343F', accent: '#F2AE86', bass: '#C9B8F0' },
      name: '로파이', blurb: '느슨한 붐뱁, 먼지 낀 소리', tempo: [68, 90], swing: 0.55, feel: 0.25, harmony: 'tension', form: 'head',
      intro: 'vamp', comp: 'lofi', bass: 'lofi', drums: 'lofi',
      color: {
        maj: [['maj9', 'maj7'], [0.6, 0.4]],
        min: [['m9', 'm7'], [0.6, 0.4]],
        tonicMin: [['m9'], [1]],
        domRes: [['dom9', 'sus', 'dom13'], [0.4, 0.3, 0.3]],
        dom: [['dom9', 'sus'], [0.5, 0.5]],
      },
      orn: { ...JAZZ_ORN, antic: 0.25, antUnit: 0.25, delay: 0.15, enclose: 0.04, approach: 0.1, blue: 0.2, fill: 0.25, fillUnit: 0.25, turn: 0.04, respond: 0.25, penta: true },
      solo: { weights: { run16: 1, eighths: 1.6, quarter: 2, syncop: 1.8, triplet: 0.3, enclose: 0.2 }, penta: true, rest: 1.8 },
      sound: { lead: 'rhodes', comp: 'rhodes', bass: 'sub' },
      fx: { lowpass: 2600, crackle: true },
    },
    funk: {
      halfTime: true,
      palette: { sleeve: '#7C3410', deep: '#55220A', accent: '#F6DC4B', bass: '#8FE3C8' },
      name: '펑크', blurb: '16분 그루브, 클라비넷', tempo: [94, 118], swing: 0.12, feel: 0.25, harmony: 'tension', form: 'solo',
      intro: 'vamp', comp: 'funk', bass: 'funk', drums: 'funk', majToDom: 0.6,
      color: {
        min: [['m7', 'm9', 'm11'], [0.4, 0.4, 0.2]],
        domRes: [['dom9', 'dom13'], [0.6, 0.4]],
        dom: [['dom9', 'dom13'], [0.6, 0.4]],
      },
      orn: { ...JAZZ_ORN, antic: 0.45, antUnit: 0.25, enclose: 0.05, approach: 0.15, blue: 0.5, fill: 0.35, fillUnit: 0.25, turn: 0.04, respond: 0.35, staccato: 0.35, penta: true },
      solo: { weights: { run16: 2, eighths: 2, syncop: 2, quarter: 1, triplet: 0.2 }, penta: true, staccato: 0.4 },
      sound: { lead: 'rhodes', comp: 'clav', bass: 'electric' },
    },
    poprock: {
      palette: { sleeve: '#163B47', deep: '#0C2731', accent: '#FFB77C', bass: '#9DE6DF' },
      name: '팝 록', blurb: '곧은 8분, 힘찬 백비트', tempo: [98, 154], swing: 0, feel: 0.5, harmony: 'basic', form: 'head',
      intro: 'vamp', comp: 'poprock', bass: 'poprock', drums: 'poprock',
      orn: { ...JAZZ_ORN, antic: 0.18, delay: 0, enclose: 0, approach: 0.06, turn: 0, fill: 0.18, blue: 0.1 },
      solo: { penta: true, weights: { eighths: 4, quarter: 2, arp: 1.5 } },
      sound: { lead: 'piano', comp: 'steel', bass: 'electric' },
    },
    reggae: {
      halfTime: true,
      palette: { sleeve: '#204438', deep: '#102C25', accent: '#F6CD67', bass: '#FF9676' },
      name: '레게', blurb: '엇박 기타, 원 드롭 리듬', tempo: [68, 96], swing: 0.08, feel: 0.5, harmony: 'tension', form: 'head',
      intro: 'vamp', comp: 'reggae', bass: 'reggae', drums: 'reggae',
      color: { maj: [['add9', '69'], [0.7, 0.3]], min: [['m7', 'm9'], [0.8, 0.2]] },
      orn: { ...JAZZ_ORN, antic: 0.33, delay: 0.12, enclose: 0, approach: 0.08, turn: 0.05, fill: 0.18, blue: 0 },
      solo: { penta: true, rest: 1.4, weights: { eighths: 2, quarter: 2, syncop: 2.5 } },
      sound: { lead: 'rhodes', comp: 'clean', bass: 'electric' },
    },
  };

  JZ.STYLES = STYLES;
  JZ.ENSEMBLE_STYLES = {
    plain: { ...STYLES.swing, name: '원곡 템포', blurb: '원래 빠르기로 테마를 연주합니다.',
      tempo: [50, 270], swing: 0, harmony: 'basic', form: 'head' },
    ...STYLES,
  };
  JZ.MODES = { original: '원곡 스타일', band: '재즈 스타일', orchestra: '오케스트라', piano: '피아노 솔로' };
  JZ.STYLE_PATTERNS = { COMP, BASS, DRUMS };
})(typeof window !== 'undefined' ? window : globalThis);
