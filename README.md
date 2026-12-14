# MusicGen

MusicGen runs in the browser with a Korean interface. Import MIDI, transcribe a recording or compose an original tune. Arrange it in one of nine band styles or nine solo piano genres, then edit the music and mix the parts.

Save a `.musicgen` project to keep working later. Export MIDI, WAV, MP3 or a two-staff piano score in MusicXML.

## Run

```bash
./run.sh
```

This opens `http://localhost:8765` in your browser. Press `Ctrl+C` in the terminal to stop it.

Running the app requires only Python 3 and a modern browser. The default piano trio, Tone.js, the MIDI parser and the abcjs notation renderer are bundled in `vendor/`. You can play the opening arrangement and export a stereo WAV without an internet connection. Additional instrument sets, guitars, electric instruments, web fonts, audio transcription and the MP3 encoder use the network.

## Workspaces

Start in **감상** and press play for a swing arrangement of *Fly Me to the Moon*. Under **올드 팝 & 재즈 스탠더드** you can also choose *Autumn Leaves*, *Moon River* or *Can't Help Falling in Love*. Each demo is an instrumental adaptation with an editable melody and chord chart. **원곡 듣기** plays its basic piano sketch.

Choose **작곡** in the top bar to write a new song. To import a file, choose **곡 열기** or drop a MIDI file, recording or `.musicgen` project anywhere on the page. The `samples/` directory contains MIDI files for testing imports.

| Tab | What you can do |
| --- | --- |
| 감상 | Listen, pause, skip ten seconds, scrub, change listening volume, compare the original or pick a demo |
| 악보 | Read sheet music or the chord chart, follow playback or play from a measure |
| 피아노롤 | See the individual parts, compare the source melody and play from a selected beat |
| 작곡 | Choose a mood, key, meter and length, then generate a new melody and chords |
| 편곡 | Choose a band style or solo piano genre, adjust rhythm and harmony, change the playing difficulty or generate another variation |
| 곡 편집 | Lock chords, rewrite sections, set the melody track and correct the recording's beat grid |
| 사운드 | Mix parts, change instruments and adjust the equalizer |

[Listening screen](docs/listening.jpg) · [Piano score](docs/sheet.jpg) · [Composer](docs/composer.jpg) · [Instrument sets](docs/sets.jpg)

Changing tabs keeps playback running in the bottom player. Click its song title to return to **감상**. The main tabs work with Left, Right, Home, End and browser history. On narrow screens **편곡 → 스타일** opens the style picker separately from the settings. Use **저장** in any tab to save or export.

## Reading the score

Open **악보 → 오선보** for a lead sheet with melody and chords in band mode or both staves in piano mode. To change instrumentation, choose **편곡 → 피아노 솔로** or **밴드 편곡**. The score always shows the arrangement. Selecting **원곡 듣기** in the listening view plays the source and suspends score tracking.

- Click a measure to play from there. **자동 넘김** turns pages during playback. Paging manually while listening turns this option off so you can look ahead.
- Choose a zoom level for larger or smaller notation. **잔음 정리** simplifies overlapping sustains within each hand for reading. Turn it off to see the full quantized lengths. It leaves playback and MusicXML unchanged.
- **악보 → 코드 차트** shows the arrangement by section. Open **곡 편집 → 코드 편집** to change source chords.

## Editing and practice

The editor and playback loop use different bar numbers.

- **Original bars** are in **곡 편집 → 코드 편집**. Click a bar, choose a root and chord quality or try a suggestion. You can split the bar into two chords. **적용** locks the choice across styles and variations. **자동으로** returns that bar to automatic harmony.
- In **곡 편집 → 선율과 구성**, **선율 다시 작곡** rewrites the melody in the selected range for a chosen mood. **구간 전조** shifts the range by the selected number of semitones, including locked chords. Click a section name to select its bars. Use the arrows to move it, duplicate or delete it, or append eight bars with **8마디 이어 작곡**.
- **Arranged bars** include the intro, solo and ending. Open **구간 반복** in the score, piano roll or player. Choose the first and last bars, enable **반복 켜기** and press **완료**. Seeking exits the loop. Exports cover the full arrangement.
- In piano mode, **편곡 → 난이도** limits simultaneous keys per hand to one for beginners or three for intermediate players. Advanced keeps the original texture. **한 손 간격** sets a maximum reach of 9, 12 or 16 semitones. Enable **자동 서스테인 페달** for sustained audio, MIDI CC64 and pedal markings.

## Saving and reopening

| Save option | Contents |
| --- | --- |
| 프로젝트 저장 | A local `.musicgen` file with song data, edits, variation number, settings, mix, EQ and loop |
| 편곡을 MIDI로 | One track per audible part, with separate hands in solo piano mode |
| 피아노 악보 저장 | Two-staff MusicXML 4.0 in solo piano mode. Notes are rounded to sixteenths before swing, timing variations and the final slowdown. |
| 편곡을 WAV로 / MP3로 | Stereo audio with the current sounds, mix and EQ. MP3 uses 192 kbps. |
| 오디오를 바꾼 MIDI / 작곡한 곡을 MIDI로 | Transcribed notes or the composed melody and accompaniment before arrangement |

**Audio projects include a copy of the original recording.** Consider this before sharing a project. MIDI imports are stored as parsed song data. Drop a project on the page to reopen it. Undo and redo cover up to 40 song edits during the current session. Reopening starts a new history.

Mute and solo affect the arrangement exports, including MIDI and MusicXML. Mixer levels, pan, reverb and EQ affect playback and the WAV/MP3 files. The player volume control affects listening only. Audio export runs in a separate browser frame. Cancelling a render leaves playback available.

## Band styles

Picking a style resets tempo, swing, harmony and form to that style's defaults.

MusicGen can count a slow song in double time, or a fast song in half time for styles such as R&B and reggae. It then fits the tempo to the style's range. The melody may speed up or slow down when the source falls outside that range.

| Style | BPM | Rhythm and accompaniment | Instruments |
| --- | --- | --- | --- |
| Swing | 96–184 | Swung 8ths, Charleston comping, two-feel then walking bass, ride cymbal | Piano, upright bass |
| Bebop | 196–260 | Fast swing, short comping stabs, walking bass throughout, dense solos, altered dominants | Piano, upright bass |
| Ballad | 54–76 | Sustained and arpeggiated chords, half-note bass, brushes | Piano, upright bass |
| Bossa nova | 118–150 | Straight 8ths, two-bar clave rhythm, root–fifth bass, cross-stick | Piano, nylon guitar |
| R&B | 70–98 | 16th-note feel, backbeat, syncopated bass, add9 / m11 / 9sus4 chords, 16th pentatonic runs | Rhodes, electric bass |
| Lo-fi | 68–90 | Lazy swung-16th boom-bap drums, late snare, low-pass filter and vinyl crackle | Rhodes, sub bass |
| Funk | 94–118 | 16th hi-hats, ghost snares, octave-popping bass, staccato clavinet, dominant 9 chords | Rhodes, clavinet, electric bass |
| Pop rock | 98–154 | Straight eighths and a strong backbeat | Piano, steel-string guitar, electric bass |
| Reggae | 68–96 | Offbeat guitar chords and a one-drop groove | Rhodes, clean electric guitar, electric bass |

## Solo piano genres

The solo piano arranger writes both hands. The melody stays on top in the right hand, with its own harmony notes underneath. The left hand plays the genre's accompaniment pattern. The difficulty and reach controls can simplify wide or dense chords.

| Genre | Left hand | Right hand |
| --- | --- | --- |
| Pop ballad | Root plus flowing 8th-note broken chords | Melody with 3rds/6ths under strong beats, octaves in the climax |
| New age | Wide 8th-note arpeggios spanning a 10th, add9/sus2 colors | Simple melody, occasional octaves |
| Classical | Alberti bass (waltz bass in 3/4) | Melody with turns and trills, closing arpeggio |
| Jazz ballad | Rootless voicings with a bass note on the downbeat, soft swing | Block chords under long melody notes, fills in gaps |
| Swing | Bass note plus 7th/10th shells in a Charleston rhythm, then walking bass with chromatic approaches in the variation | Bebop 8th-note lines in the gaps, locked-hands block chords in the variation |
| Stride | Bass note or 10th on 1 and 3, chord on 2 and 4 | Melody in octaves with chord stabs |
| Bossa nova | Root and fifth with syncopated guitar-like chords | Melody with light anticipations |
| R&B | Octave bass on beat 1, lush rootless voicings (maj9, m11, 9sus4) pushed onto 16ths, 16th approach notes and 16th swing, half time for fast songs | 16th pentatonic riffs in the gaps, blue-note slides |
| Boogie-woogie | Swung walking boogie pattern, dominant 7ths | Melody with blue-note grace notes and stabs |

An intro leads into the theme and an optional variation with octaves and richer harmony. The piece closes with a rolled chord and a gentle slowdown.

## Composer

Open **작곡** (or go directly to `/#compose`) and pick a mood, key, mode, meter (4/4 or a 3/4 waltz) and length (16 or 32 bars). You can switch tabs and keep listening while you try different settings. **새 곡 작곡하기** replaces the current song, so save any work you want to keep first.

Choose a bright, calm, sad, exciting, dreamy or jazzy mood. Each has its own chord progression templates. The composer uses AB, AA′ or AABA form, with a half cadence at the end of the first A and an authentic cadence at the end of the last A.

The composer repeats and varies a melodic motif. It favors chord tones on strong beats, stepwise motion and rests between phrases. The bridge climbs into a higher register.

MusicGen arranges the new song in the current band style or piano genre. Press play in the bottom player or open **악보** to read it. Use **같은 설정으로 다시 작곡** for another song with the same settings. If you've changed the controls, **현재 곡 설정 불러오기** restores the current song's original composition settings. Reopening a composed project also restores those settings.

## Audio to MIDI

WAV, MP3 and other audio files are transcribed in the browser with Spotify's [Basic Pitch](https://github.com/spotify/basic-pitch-ts) model (TensorFlow.js). A dedicated worker runs the model.

1. The audio is resampled to 22 kHz mono.
2. Basic Pitch detects polyphonic notes.
3. The tempo and the first downbeat are estimated from the note onsets.
4. The notes are passed to the same analyzer used for MIDI files.

Recordings of a single instrument or a clear lead line work best. Full band mixes give a rougher result. Use a recording between 2 seconds and 10 minutes long. Browser codec support varies.

Analysis starts in 4/4. Open **곡 편집 → 원곡 정보 → 오디오 박자 보정** to set the original BPM, first downbeat in milliseconds and meter (3/4 or 4/4). **원본 다시 분석** rebuilds the song from the original note detection times. This replaces song edits, so use it before editing or use **실행 취소** to recover the previous version.

## Instrument sets

Choose **사운드 → 악기 소리 → 스튜디오 · C5 그랜드** to hear the recorded trio. The piano switches between six stereo recordings per sampled key according to touch and plays the resonance of the strings on release. Repeated double bass plucks alternate between two takes. Each drum hit cycles through three takes at the selected intensity. Playback and audio export use the same selection order.

| Set | What it uses |
| --- | --- |
| 스튜디오 · C5 그랜드 (default) | Salamander Yamaha C5 grand, Meatbass double bass and Virtuosity Drums from local files. Musyng Kite supplies guitars, electric piano, clavinet and electric bass online. |
| 기존 스튜디오 | Previous set with single-layer Salamander piano, Musyng Kite backing instruments and VCSL percussion |
| MusyngKite 정밀 | A separate Musyng Kite sample for each semitone in the supported instrument ranges. Larger download. |
| MusyngKite | All instruments from the Musyng Kite General MIDI soundfont + VCSL drums |
| FluidR3 | All instruments from FluidR3 GM + VCSL drums |
| FatBoy | All instruments from FatBoy + VCSL drums |
| Light (가벼운 소리) | Salamander piano, a small selection of VCSL percussion and synthesized backing instruments |

The bundled trio uses about 16 MB on disk. The browser loads just the recordings needed for the current music and reuses them across plays and exports. If a sample is unavailable, the player falls back to an available sound and retries the missing file on the next play. Brushes, sub bass and vinyl noise are synthesized, as is the kick outside the default set.

## Equalizer

A low shelf, four peaking bands and a high shelf shape the sound. The live spectrum appears behind the response curve.

- Drag a handle to change frequency and gain, scroll over it to change its width (Q), and double-click it to reset.
- Use the arrow keys to select a band and change its gain. Shift + arrows change its frequency.
- Choose a preset such as warm, bright or melody focus. Use bypass to compare with the unfiltered sound.

The equalizer applies to playback and to WAV/MP3 exports. Your instrument set and equalizer are remembered in your browser.

## Settings

| Setting | What it does |
| --- | --- |
| Melody preservation (선율 보존) | Reduce ornaments and keep the theme closer to the detected melody |
| Timing preservation (선율 타이밍 보존) | Move melody attacks back toward their original timing before grid snapping |
| Humanization (연주 미세 변화) | Adjust small performance variations |
| Accompaniment density (반주 밀도) | Thin out comping or left-hand patterns while keeping the melody |
| Swing (스윙) | How late the off-beats land. Jazz styles swing 8th notes. R&B, lo-fi and funk swing 16th notes. 8th-note swing flattens automatically at fast tempos. |
| Improvisation (즉흥 정도) | How many ornaments, anticipations and fills go into the theme, and how dense the solo is |
| Tempo (템포) | Starts at the original tempo fitted to the style's range |
| Harmony (화성) | **7th chords** / **Tensions** (9, 11, 13, b9…) / **Reharmonization** (added ii–V's, tritone substitutes, tonic substitutes) |
| Form (구성) | **Theme only** or **Theme + solo** (band) / **Theme + variation** (piano). Songs over 40 bars return with only the last 8 bars of the theme. |
| Bass (베이스) | Band swing offers **Auto** (two-feel, then walking) / **Walking** / **Two-feel** |

## How the analysis works

1. The analyzer aligns notes to the nearest sixteenth or triplet. It pads short or long bars in mixed-meter songs to keep later downbeats aligned. It uses the tempo held for the longest elapsed time.
2. It ranks melody candidates by coverage, single-note playing, register, density, instrument and track name. Names such as "Lead vocal" and "Main" score higher. Bass and backing parts score lower. The next-best track can fill gaps longer than two bars.
3. Krumhansl–Kessler profiles estimate the key. A Viterbi pass selects chords at half-bar intervals.
4. The arranger colors the chords for the style, checks substitutions against the melody and applies locked chords. It writes the theme and backing parts, then applies swing and timing variations.

The same settings and variation number always produce the same arrangement.

## Limitations

- If melody detection picks the wrong part, choose a track under **곡 편집 → 원곡 정보 → 멜로디 트랙**. Changing the track after structural edits reanalyzes the original song. You can undo this change.
- The arranger keeps the melody and chords and replaces the original accompaniment, including riffs, bass lines and interludes. Songs whose identity is a backing riff will sound quite different.
- Audio transcription of dense mixes is approximate. Meter and downbeat correction cannot recover missing notes.
- Tempo changes within a song are ignored (the longest-held tempo is used). Bars lasting three quarter notes, including 6/8, use 3/4 patterns. The remaining meters use 4/4.
- Sources and edited songs are limited to 4,096 bars. A long WAV/MP3 render needs memory for the full stereo buffer. Split very long songs for export.
- MusicXML simplifies triplets, grace notes and performance timing. Check the score in your notation editor before printing.

## Credits and licenses

See the [studio sample notes](vendor/studio/README.md) for source revisions, processing details and rebuild instructions. The instrument licenses in this table cover the sampled sounds. The demo songs are separate compositions.

| What | License |
| --- | --- |
| Salamander Grand Piano V3 (Alexander Holm) | CC BY 3.0 |
| [Meatbass](https://github.com/sfzinstruments/karoryfer.meatbass) (Karoryfer Samples) | CC0 1.0 |
| [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) (Versilian Studios, Karoryfer Samples and Austin McMahon) | CC0 1.0 |
| FluidR3 GM soundfont (Frank Wen), via [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) | CC BY 3.0 |
| Musyng Kite soundfont, via midi-js-soundfonts | CC BY-SA 3.0 |
| FatBoy soundfont, via midi-js-soundfonts | CC BY-SA 3.0 |
| [VCSL](https://github.com/sgossner/VCSL) percussion (Versilian Studios) | CC0 1.0 |
| [Basic Pitch](https://github.com/spotify/basic-pitch-ts) (Spotify), TensorFlow.js | Apache 2.0 |
| [Tone.js](https://github.com/Tonejs/Tone.js), @tonejs/midi | MIT |
| [lamejs](https://github.com/zhuker/lamejs) MP3 encoder | LGPL 3.0 |

The sound credits are also available under **사운드 → 악기 소리 → 사용한 소리와 라이선스**. [abcjs](https://github.com/paulrosen/abcjs) renders the sheet music under the [MIT license](vendor/abcjs_basic.LICENSE).

## Tests

With Node.js 22, run `node --test tests/*.test.cjs`. The suite has no npm dependencies. It checks 1,296 demo and composer combinations across the arrangers, a 160,000-note input, timing, editing, project validation, exports and coverage of all 310 studio samples.

For the optional browser test, start `python3 serve.py 8765` and run the following in a second terminal. This example installs Playwright and the browsers in a temporary directory.

```bash
test_dir=$(mktemp -d)
npm install --prefix "$test_dir" --no-save playwright
export NODE_PATH="$test_dir/node_modules"
export PLAYWRIGHT_BROWSERS_PATH="$test_dir/browsers"
"$NODE_PATH/.bin/playwright" install chromium webkit
node tests/browser.cjs
MUSICGEN_BROWSER=webkit node tests/browser.cjs
```

Set `MUSICGEN_URL` for a different local address. The browser tests block external requests and check tab navigation, playback, sheet music, composition and its saved settings, the sample files, chord edits, immediate MIDI export, project reopening, MusicXML and narrow screens. They also verify local trio playback, reuse of decoded samples and stereo WAV output across rendering intervals. Online instruments, audio transcription and MP3 encoding require separate online checks.

## Files

```
index.html         Page
css/style.css      Workspace layout, controls and dialogs
css/player.css     Listening layout and persistent playback controls
css/sheet.css      Score page and measure highlights
js/workspace.js    Tabs, keyboard navigation and URL history
js/cover.js        Repeatable cover illustrations
js/timeline.js     Playback overview and seeking
js/theory.js       Chord types, scales, key detection, seeded random numbers
js/styles.js       Band style definitions (patterns, chord colors, instruments, colors)
js/analyze.js      Melody, key, chord and tempo analysis for MIDI
js/harmony.js      Chord colors, substitutions and scales
js/rhythm.js       Comping, bass lines and drum patterns
js/arrange.js      Band form, melodic variation, soloing and performance timing
js/piano.js        Solo piano arrangement engine and genres
js/compose.js      Original song composer
js/editor.js       Chord overrides, edit controls and undo history
js/sections.js     Range and section operations
js/transcribe.js   Audio decoding, tempo estimation and beat correction
js/pitch-worker.js Basic Pitch note detection
js/project.js      Versioned project storage and validation
js/demos.js        Demo songs
js/eq.js           Equalizer controls, response curve and spectrum
js/mixer.js        Per-part controls and solo/mute selection
js/studio.js       Sample selection, per-note playback and release resonances
js/player.js       Instrument sets, playback and offline audio graph
js/jobs.js         Isolated audio render jobs and cancellation
js/encode.js       MIDI, WAV and MP3 writers
js/score.js        Shared notation grid and two-staff MusicXML writer
js/notation.js     ABC notation, release simplification and bar positions
js/sheet.js        Rendered score pages and playback tracking
js/roll.js         Piano roll, chord chart
js/app.js          UI wiring
serve.py, run.sh   Local server
samples/           Test MIDI files
tests/             Node and optional browser tests
tools/prepare_studio.py  Optional script to rebuild the studio samples
vendor/            Bundled Tone.js, MIDI and abcjs distributions and licenses
vendor/studio/     Grand piano, upright bass and jazz drum samples and credits
```
