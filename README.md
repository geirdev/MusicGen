# MusicGen

MusicGen turns a song into a new arrangement right in the browser:

- **Bring a song**: drop in a MIDI file, or a WAV/MP3 recording that is transcribed to MIDI, or let MusicGen compose an original tune.
- **Arrange it** as a band (swing, bebop, ballad, bossa nova, R&B, lo-fi or funk) or as a complete two-handed **solo piano** piece (pop ballad, new age, classical, jazz ballad, swing, stride, bossa nova, R&B or boogie-woogie).
- **Shape the sound** with five free, license-safe instrument sets and a six-band equalizer with a live spectrum.
- **Save** the result as MIDI, WAV or MP3.

The interface is in Korean.

## Run

```bash
./run.sh
```

This opens `http://localhost:8765` in your browser. Press `Ctrl+C` in the terminal to stop it.

You only need Python 3; there is nothing to install. Tone.js and the MIDI parser are bundled in `vendor/`. Instrument samples, fonts, the audio-to-MIDI model and the MP3 encoder use the network. If a sample set can't be loaded, a similar synth sound plays instead.

## How to use

1. **Bring a song** using the yellow panel:
   - Drag in a MIDI file (`.mid`) or an audio file (`.wav`, `.mp3`, `.m4a`, `.ogg`, `.flac`), or click the panel to pick one.
   - Audio is transcribed to MIDI first; a progress window shows each step.
   - **Compose a new song** (새 곡 작곡하기) opens the composer.
   - The demo buttons load public-domain tunes.
2. **Choose how to arrange it** with the two tabs, **Band** (밴드 편곡) and **Solo piano** (피아노 솔로), then pick a style or genre tile. Press play or the space bar.
3. **Fix the melody if needed.** For multi-track files, the **melody track** (멜로디 트랙) box shows which track was used as the tune. If you hear the wrong line, pick the vocal or lead track there.
4. **Compare and vary.** **Play original** (원곡 듣기) plays the source (for audio input, the actual recording). **New variation** (새 변주 만들기) gives a different take with the same settings. Clicking a bar in the piano roll or chord chart plays from there.
5. **Shape the sound** in the **Instruments** (악기 소리) and **Equalizer** (이퀄라이저) section below the piano roll.
6. **Save** (저장) offers:
   - the arrangement as **MIDI** (one track per part; solo piano as right and left hand),
   - the arrangement as **WAV** or **MP3**, rendered offline with the chosen instrument set and equalizer,
   - for audio input, **the transcribed MIDI**; for composed songs, **the lead sheet as MIDI**.

Test MIDI files are in `samples/`. Inputs longer than 4,096 bars should be split before import. The audio analysis runs in a dedicated worker. Offline export uses an isolated audio context so cancelling the job leaves playback available.

## Tests

With Node.js 22, run `node --test tests/*.test.cjs`. No npm install is needed. The tests cover the demo and composer settings across all arrangers, timing, melody extraction, large inputs, seeking and MIDI metadata.

## Band styles

Picking a style switches the screen colors and resets tempo, swing, harmony and form to that style's defaults.

If the original tempo is outside the style's range, MusicGen counts the song in double time (a slow song played as swing or bossa nova) or half time (a fast song played as R&B, lo-fi or funk). That way the melody keeps its original real-time speed. Ballad is the exception: it slows the song down on purpose.

| Style | BPM | Rhythm and accompaniment | Instruments |
| --- | --- | --- | --- |
| Swing | 96–184 | Swung 8ths, Charleston comping, two-feel then walking bass, ride cymbal | Piano, upright bass |
| Bebop | 196–260 | Fast swing, short comping stabs, walking bass throughout, dense solos, altered dominants | Piano, upright bass |
| Ballad | 54–76 | Sustained and arpeggiated chords, half-note bass, brushes | Piano, upright bass |
| Bossa nova | 118–150 | Straight 8ths, two-bar clave rhythm, root–fifth bass, cross-stick | Piano, nylon guitar |
| R&B | 70–98 | 16th-note feel, backbeat, syncopated bass, add9 / m11 / 9sus4 chords, 16th pentatonic runs | Rhodes, electric bass |
| Lo-fi | 68–90 | Lazy swung-16th boom-bap drums, late snare, low-pass filter and vinyl crackle | Rhodes, sub bass |
| Funk | 94–118 | 16th hi-hats, ghost snares, octave-popping bass, staccato clavinet, dominant 9 chords | Rhodes, clavinet, electric bass |

## Solo piano genres

The solo piano arranger writes both hands. The melody stays on top in the right hand, with its own harmony notes underneath. The left hand plays the genre's accompaniment pattern. Hand spans stay playable, and low notes are never stacked into muddy thirds.

| Genre | Left hand | Right hand |
| --- | --- | --- |
| Pop ballad | Root plus flowing 8th-note broken chords | Melody with 3rds/6ths under strong beats, octaves in the climax |
| New age | Wide 8th-note arpeggios spanning a 10th, add9/sus2 colors | Simple melody, occasional octaves |
| Classical | Alberti bass (waltz bass in 3/4) | Melody with turns and trills, closing arpeggio |
| Jazz ballad | Rootless voicings with a bass note on the downbeat, soft swing | Block chords under long melody notes, fills in gaps |
| Swing | Bass note plus 7th/10th shells in a Charleston rhythm; walking bass with chromatic approaches in the variation | Bebop 8th-note lines in the gaps, locked-hands block chords in the variation |
| Stride | Bass note or 10th on 1 and 3, chord on 2 and 4 | Melody in octaves with chord stabs |
| Bossa nova | Root and fifth with syncopated guitar-like chords | Melody with light anticipations |
| R&B | Octave bass on beat 1, lush rootless voicings (maj9, m11, 9sus4) pushed onto 16ths, 16th approach notes; 16th swing, half time for fast songs | 16th pentatonic riffs in the gaps, blue-note slides |
| Boogie-woogie | Swung walking boogie pattern, dominant 7ths | Melody with blue-note grace notes and stabs |

Form: intro → theme → (optionally) a varied chorus with the melody in octaves and richer harmony → an ending with a rolled final chord and a gentle ritardando.

## Composer

**Compose a new song** (새 곡 작곡하기) asks for a mood, key, major/minor, meter (4/4 or a 3/4 waltz) and length (16 or 32 bars).

- **Moods:** bright, calm, sad, exciting, dreamy, jazzy.
- **Form:** AB, AA′ or AABA. The first A ends on a half cadence and the last on an authentic cadence.
- **Harmony:** progressions come from mood-appropriate templates.
- **Melody:** built from a motif that is repeated, sequenced and varied. Strong beats land on chord tones, motion is mostly stepwise, there are breathing rests between phrases, and the bridge climbs higher.

The composed song is arranged right away with the current band style or piano genre. **Compose again with the same settings** (같은 설정으로 다시 작곡) under the title writes another one.

## Audio to MIDI

WAV, MP3 and other audio files are transcribed in the browser with Spotify's [Basic Pitch](https://github.com/spotify/basic-pitch-ts) model (TensorFlow.js). The steps:

1. The audio is resampled to 22 kHz mono.
2. Basic Pitch detects polyphonic notes.
3. The tempo and the first downbeat are estimated from the note onsets.
4. The notes are passed to the same analyzer used for MIDI files.

Recordings of a single instrument or a clear lead line work best. Full band mixes give a rougher result. The limit is 10 minutes per file.

## Instrument sets

| Set | What it uses |
| --- | --- |
| Studio (스튜디오, default) | Salamander Grand Piano + Musyng Kite for Rhodes, clavinet, nylon guitar and basses + real VCSL cymbals, hi-hats and snare |
| MusyngKite | All instruments from the Musyng Kite General MIDI soundfont + VCSL drums |
| FluidR3 | All instruments from FluidR3 GM + VCSL drums |
| FatBoy | All instruments from FatBoy + VCSL drums |
| Light (가벼운 소리) | Salamander piano; everything else synthesized (fastest to load) |

The kick drum, brushes and lo-fi vinyl noise are always synthesized. Samples are loaded per instrument the first time a style needs them.

## Equalizer

Six bands: low shelf, four peaking bands and a high shelf. A live spectrum analyser runs behind the response curve.

- **Mouse:** drag a handle to change frequency and gain, scroll over it to change its width (Q), and double-click it to reset.
- **Keyboard:** arrow keys pick a band and change its gain; Shift + arrows change its frequency.
- **Presets:** flat, jazz club, warm, bright, bass boost, melody focus, space, old radio. There is also a bypass switch.

The equalizer applies to playback and to WAV/MP3 exports. Your instrument set and equalizer are remembered in your browser.

## Settings

| Setting | What it does |
| --- | --- |
| Swing (스윙) | How late the off-beats land. Jazz styles swing 8th notes; R&B, lo-fi and funk swing 16th notes. 8th-note swing flattens automatically at fast tempos. |
| Improvisation (즉흥 정도) | How many ornaments, anticipations and fills go into the theme, and how dense the solo is |
| Tempo (템포) | Starts at the original tempo fitted to the style's range |
| Harmony (화성) | **7th chords** / **Tensions** (9, 11, 13, b9…) / **Reharmonization** (added ii–V's, tritone substitutes, tonic substitutes) |
| Form (구성) | **Theme only** or **Theme + solo** (band) / **Theme + variation** (piano). Songs over 40 bars return with only the last 8 bars of the theme. |
| Bass (베이스) | Band swing only: **Auto** (two-feel, then walking) / **Walking** / **Two-feel** |

## How the analysis works

1. **Melody** (`js/analyze.js`):
   - Notes are snapped to a 16th or triplet grid. Odd bars such as an inserted 2/4 or 6/4 are padded so downbeats stay aligned.
   - The tempo used is the one held longest.
   - Each track gets a melody score based on:
     - how much of the song it plays in
     - whether it plays single notes
     - whether it sits in singing range
     - note density
     - instrument (voice, sax, flute and lead synths score higher; bass and pads score lower)
     - track name ("Lead vocal" or "Main" score higher; "Backing", "Rhythm" or "Base" score lower)
   - Gaps of more than 2 bars in the chosen track are filled from the next-best track.
2. **Key and chords**: the key comes from Krumhansl–Kessler profiles, and the chords for each half bar from a Viterbi pass.
3. **Arrangement** (`js/arrange.js`, `js/piano.js`): chords are recolored for the style. Substitutions are only used where they don't clash with the melody. The theme is ornamented, and parts are written from style pattern tables (`js/styles.js`) or piano textures. Swing and slight humanizing are applied at the end.

The same settings and variation number always produce the same arrangement.

## Limitations

- Melody detection is a guess; if it's wrong, choose the track under **melody track**.
- Only the melody and chords are kept from the source; the original accompaniment (riffs, bass lines, interludes) is replaced. Songs whose identity is a backing riff will sound quite different.
- Audio transcription of dense mixes is approximate, and the meter of audio input is assumed to be 4/4.
- Tempo changes within a song are ignored (the longest-held tempo is used). 3/4 songs get waltz or simplified patterns; other meters are treated as 4/4.
- Rendering a long song to WAV/MP3 takes a while (roughly 5–20× faster than real time).

## Credits and licenses

| What | License |
| --- | --- |
| Salamander Grand Piano V3 (Alexander Holm) | CC BY 3.0 |
| FluidR3 GM soundfont (Frank Wen), via [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) | CC BY 3.0 |
| Musyng Kite soundfont, via midi-js-soundfonts | CC BY-SA 3.0 |
| FatBoy soundfont, via midi-js-soundfonts | CC BY-SA 3.0 |
| [VCSL](https://github.com/sgossner/VCSL) percussion (Versilian Studios) | CC0 1.0 |
| [Basic Pitch](https://github.com/spotify/basic-pitch-ts) (Spotify), TensorFlow.js | Apache 2.0 |
| [Tone.js](https://github.com/Tonejs/Tone.js), @tonejs/midi | MIT |
| [lamejs](https://github.com/zhuker/lamejs) MP3 encoder | LGPL 3.0 |

The same list is in the app under **Sounds and licenses** (사용한 소리와 라이선스) at the bottom of the page.

## Files

```
index.html         Page
css/style.css      Styles
js/theory.js       Chord types, scales, key detection, seeded random numbers
js/styles.js       Band style definitions (patterns, chord colors, instruments, colors)
js/analyze.js      MIDI → melody, key and chord analysis; tempo fitting
js/arrange.js      Band arrangement engine
js/piano.js        Solo piano arrangement engine and genres
js/compose.js      Original song composer
js/transcribe.js   Audio → MIDI (Basic Pitch) with tempo and beat estimation
js/demos.js        Demo songs
js/eq.js           Equalizer: bands, presets, response curve, interactive display
js/player.js       Instrument sets, playback, offline WAV/MP3 rendering, MIDI export
js/roll.js         Piano roll, chord chart
js/app.js          UI wiring
serve.py, run.sh   Local server
samples/           Test MIDI files
```
