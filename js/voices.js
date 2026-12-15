// 악기 번호(악보를 연주할 악기)와 가상악기(그 소리를 낼 음원)를 독립적으로 정한다.
(function (root) {
  const JZ = root.JZ;
  const GM_NAMES = [
    'Piano', 'Bright Piano', 'Electric Grand', 'Honky-tonk', 'Electric Piano', 'Electric Piano 2', 'Harpsichord', 'Clavinet',
    'Celesta', 'Glockenspiel', 'Music Box', 'Vibraphone', 'Marimba', 'Xylophone', 'Tubular Bells', 'Dulcimer',
    'Organ', 'Percussive Organ', 'Rock Organ', 'Church Organ', 'Reed Organ', 'Accordion', 'Harmonica', 'Bandoneon',
    'Nylon Guitar', 'Steel Guitar', 'Jazz Guitar', 'Clean Guitar', 'Muted Guitar', 'Overdrive Guitar', 'Distortion Guitar', 'Guitar Harmonics',
    'Acoustic Bass', 'Finger Bass', 'Pick Bass', 'Fretless Bass', 'Slap Bass', 'Slap Bass 2', 'Synth Bass', 'Synth Bass 2',
    'Violin', 'Viola', 'Cello', 'Contrabass', 'Tremolo Strings', 'Pizzicato', 'Harp', 'Timpani',
    'Strings', 'Slow Strings', 'Synth Strings', 'Synth Strings 2', 'Choir', 'Voice', 'Synth Voice', 'Orchestra Hit',
    'Trumpet', 'Trombone', 'Tuba', 'Muted Trumpet', 'French Horn', 'Brass', 'Synth Brass', 'Synth Brass 2',
    'Soprano Sax', 'Alto Sax', 'Tenor Sax', 'Baritone Sax', 'Oboe', 'English Horn', 'Bassoon', 'Clarinet',
    'Piccolo', 'Flute', 'Recorder', 'Pan Flute', 'Bottle', 'Shakuhachi', 'Whistle', 'Ocarina',
    'Square Lead', 'Saw Lead', 'Calliope Lead', 'Chiff Lead', 'Charang Lead', 'Voice Lead', 'Fifths Lead', 'Bass Lead',
    'New Age Pad', 'Warm Pad', 'Polysynth Pad', 'Choir Pad', 'Bowed Pad', 'Metallic Pad', 'Halo Pad', 'Sweep Pad',
    'Rain', 'Soundtrack', 'Crystal', 'Atmosphere', 'Brightness', 'Goblins', 'Echoes', 'Sci-fi',
    'Sitar', 'Banjo', 'Shamisen', 'Koto', 'Kalimba', 'Bagpipe', 'Fiddle', 'Shanai',
    'Tinkle Bell', 'Agogo', 'Steel Drums', 'Woodblock', 'Taiko', 'Melodic Tom', 'Synth Drum', 'Reverse Cymbal',
    'Fret Noise', 'Breath', 'Seashore', 'Bird', 'Telephone', 'Helicopter', 'Applause', 'Gunshot',
  ];

  // midi-js-soundfonts의 폴더 이름. 배열 순서가 0부터 시작하는 GM 프로그램 번호다.
  const GM_FILES = [
    'acoustic_grand_piano', 'bright_acoustic_piano', 'electric_grand_piano', 'honkytonk_piano', 'electric_piano_1', 'electric_piano_2', 'harpsichord', 'clavinet',
    'celesta', 'glockenspiel', 'music_box', 'vibraphone', 'marimba', 'xylophone', 'tubular_bells', 'dulcimer',
    'drawbar_organ', 'percussive_organ', 'rock_organ', 'church_organ', 'reed_organ', 'accordion', 'harmonica', 'tango_accordion',
    'acoustic_guitar_nylon', 'acoustic_guitar_steel', 'electric_guitar_jazz', 'electric_guitar_clean', 'electric_guitar_muted', 'overdriven_guitar', 'distortion_guitar', 'guitar_harmonics',
    'acoustic_bass', 'electric_bass_finger', 'electric_bass_pick', 'fretless_bass', 'slap_bass_1', 'slap_bass_2', 'synth_bass_1', 'synth_bass_2',
    'violin', 'viola', 'cello', 'contrabass', 'tremolo_strings', 'pizzicato_strings', 'orchestral_harp', 'timpani',
    'string_ensemble_1', 'string_ensemble_2', 'synth_strings_1', 'synth_strings_2', 'choir_aahs', 'voice_oohs', 'synth_choir', 'orchestra_hit',
    'trumpet', 'trombone', 'tuba', 'muted_trumpet', 'french_horn', 'brass_section', 'synth_brass_1', 'synth_brass_2',
    'soprano_sax', 'alto_sax', 'tenor_sax', 'baritone_sax', 'oboe', 'english_horn', 'bassoon', 'clarinet',
    'piccolo', 'flute', 'recorder', 'pan_flute', 'blown_bottle', 'shakuhachi', 'whistle', 'ocarina',
    'lead_1_square', 'lead_2_sawtooth', 'lead_3_calliope', 'lead_4_chiff', 'lead_5_charang', 'lead_6_voice', 'lead_7_fifths', 'lead_8_bass__lead',
    'pad_1_new_age', 'pad_2_warm', 'pad_3_polysynth', 'pad_4_choir', 'pad_5_bowed', 'pad_6_metallic', 'pad_7_halo', 'pad_8_sweep',
    'fx_1_rain', 'fx_2_soundtrack', 'fx_3_crystal', 'fx_4_atmosphere', 'fx_5_brightness', 'fx_6_goblins', 'fx_7_echoes', 'fx_8_scifi',
    'sitar', 'banjo', 'shamisen', 'koto', 'kalimba', 'bagpipe', 'fiddle', 'shanai',
    'tinkle_bell', 'agogo', 'steel_drums', 'woodblock', 'taiko_drum', 'melodic_tom', 'synth_drum', 'reverse_cymbal',
    'guitar_fret_noise', 'breath_noise', 'seashore', 'bird_tweet', 'telephone_ring', 'helicopter', 'applause', 'gunshot',
  ];
  const GM_GROUPS = ['피아노', '건반 타악기', '오르간', '기타', '베이스', '현악기', '앙상블', '금관악기',
    '리드 악기', '목관악기', '신스 리드', '신스 패드', '신스 효과', '민속 악기', '타악기', '효과음'];
  const DRUM_KITS = {
    0: '스탠더드 1', 1: '스탠더드 2', 2: '스탠더드 3', 8: '룸', 16: '파워',
    24: '일렉트로닉', 25: '808 / 909', 26: '댄스', 32: '재즈', 40: '브러시', 48: '오케스트라', 56: '효과음', 127: 'CM-64',
  };
  const synthPrograms = { piano: 0, rhodes: 4, clav: 7, nylon: 24, steel: 25, clean: 27, upright: 32, electric: 33, sub: 38 };
  const GM_PROGRAM = { ...synthPrograms, tenor: 66 };
  const aliases = Object.fromEntries(Object.entries(synthPrograms).map(([k, v]) => [v, k]));
  const studioDrums = { 35: 'kick', 36: 'kick', 37: 'rim', 38: 'snare', 40: 'snare', 42: 'hat',
    44: 'hat', 46: 'ohat', 49: 'crash', 51: 'ride', 57: 'crash', 59: 'ride' };
  const channels = { melody: 0, comp: 1, bass: 2, drums: 9 };
  const BAND_SOUND = Object.freeze({ lead: 'tenor', comp: 'piano', bass: 'upright', drums: 32 });
  const defaultVoices = () => ({ band: {}, piano: {}, source: {}, ensemble: {}, sourceSet: 'gs' });

  // 원곡과 재즈가 공유하는 트랙은 프로그램을 따로 기억하고, 가상악기는 같이 쓴다.
  const programKey = (arr, track) => arr.ensemble === 'band' && track.source != null ? 'jazzProgram' : 'program';

  function syncEnsemble(arr, voices) {
    const midi = arr.tracks.some(t => t.source != null);
    if (midi) arr.setKey = voices.ensembleSet || voices.sourceSet;
    arr.voices = arr.tracks.map(t => {
      const key = programKey(arr, t);
      const source = voices.source[t.source];
      const choice = voices.ensemble[t.id];
      return {
        program: choice?.[key] ?? (key === 'program' ? source?.program : undefined),
        set: choice?.set ?? source?.set,
      };
    });
  }

  function trackPatch(arr, n) {
    const choice = arr.voices?.[n.track];
    const program = choice?.program ?? n.program ?? arr.tracks[n.track].program ?? 0;
    return { program, bank: choice?.program == null ? n.bank || 0 : 0 };
  }

  // 원곡에서 같은 채널을 공유하는 트랙의 컨트롤러는 한 묶음이다.
  // 새로 쓴 파트는 편성에 따라 채널이 달라져도 믹서 설정을 유지한다.
  const mixKey = t => t.source != null ? 'ch' + t.channel : t.id;
  const extraParts = ['line0', 'line1', 'violin', 'strings', 'cello', 'flute', 'horn', 'harp', 'comp', 'bass', 'drums'];

  function partPrograms(arr) {
    const s = arr.sound || { lead: 'piano', comp: 'piano', bass: 'upright' };
    return arr.piano ? { melody: 0, comp: 0 }
      : { melody: GM_PROGRAM[s.lead], comp: GM_PROGRAM[s.comp], bass: GM_PROGRAM[s.bass], drums: s.drums ?? 0 };
  }

  // 메뉴에 표시한 음원과 재생기가 쓰는 음원이 같아야 한다.
  function resolveBank(key, program, kit, source, styleSub = false) {
    const set = JZ.SOUND_SETS[key];
    if (key === 'gs') return 'gs';
    if (kit) {
      if (key === 'studio' && (program === 0 || program === 32)) return null;
      return source || program !== 0 ? 'gs' : null;
    }
    if (key === 'studio' && (program === 0 || program === 32)) return null;
    if (program === 0 && set.piano === 'salamander') return 'salamander';
    if (styleSub) return null;
    if (!set.gm || (key === 'studio' && !aliases[program])) return aliases[program] && !set.gm ? null : 'gs';
    return (set.dense ? 'dense:' : '') + set.gm + '/' + GM_FILES[program];
  }

  function bankLabel(key, program, kit, source, styleSub) {
    const bank = resolveBank(key, program, kit, source, styleSub);
    if (bank === 'gs') return 'GeneralUser GS';
    if (bank === 'salamander') return 'Salamander';
    if (bank) return key === 'detail' ? 'MusyngKite 정밀' : JZ.SOUND_SETS[key].gm.replace('_GM', '');
    if (kit) return key === 'studio' ? 'Virtuosity Drums' : 'VCSL 드럼';
    if (key === 'studio' && program === 0) return 'Yamaha C5';
    if (key === 'studio' && program === 32) return 'Meatbass';
    return '내장 신디사이저';
  }

  // 원본 트랙의 악기가 도중에 바뀌면 음표에 기록한 프로그램을 우선한다.
  function assignVoices(arr, notes, setKey) {
    const defaults = partPrograms(arr);
    const roles = { melody: 'lead', comp: arr.piano ? 'lh' : 'comp', bass: arr.piano ? 'lh' : 'bass', drums: 'drum', original: 'original' };
    return notes.map(n => {
      const track = arr.tracks?.[n.track];
      const choice = arr.voices?.[track ? n.track : n.part] || {};
      const patch = track && trackPatch(arr, n);
      const program = patch?.program ?? choice.program ?? defaults[n.part] ?? 0;
      const channel = track ? (track.isDrum ? 9 : track.channel ?? n.track % 9) : channels[n.part] ?? 0;
      const drum = track?.isDrum ? studioDrums[n.pitch] : n.drum;
      const key = choice.set || arr.setKey || setKey;
      const kit = channel === 9;
      const alias = aliases[program];
      const styleSub = alias === 'sub' && !track && choice.program == null;
      let bank = resolveBank(key, program, kit, !!track, styleSub);
      if (track?.isDrum && !drum) bank = 'gs';
      if (n.drum === 'pop') bank = null;
      const mix = arr.ensemble ? mixKey(track) : n.part;
      const midiBank = arr.ensemble ? patch.bank : undefined;
      const controlled = track && (n.part === 'original' || track.source != null);
      return { ...n, mix, drum, voice: { key, program, channel, midiBank, controlled, role: roles[n.part], bank, alias, kit } };
    });
  }

  Object.assign(JZ, { GM_NAMES, GM_FILES, GM_GROUPS, GM_PROGRAM, DRUM_KITS, BAND_SOUND, defaultVoices, partPrograms,
    bankLabel, assignVoices, syncEnsemble, programKey, trackPatch, mixKey, extraParts });
})(typeof window !== 'undefined' ? window : globalThis);
