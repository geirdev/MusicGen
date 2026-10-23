# MusicGen

Drop in a MIDI file and MusicGen pulls out the melody, works out the chords, and re-arranges the song in the style you pick (swing, bebop, ballad, bossa nova, R&B, lo-fi or funk). It plays the arrangement right in the browser, and you can save it as a MIDI file.

The interface is in Korean.

## Run

```bash
./run.sh
```

This opens `http://localhost:8765` in your browser. Press `Ctrl+C` in the terminal to stop it.

You only need Python 3; there is nothing to install. An internet connection is required, because Tone.js and the instrument samples are loaded from CDNs. The samples are piano and drums, plus nylon guitar for bossa nova and electric bass for R&B and funk. If a sample set can't be loaded, a similar synth sound plays instead.

## How to use

1. Drag a MIDI file (`.mid`, `.midi`) onto the yellow panel, or click it to pick a file. To try it right away, press one of the demo song buttons.
2. Choose an **arrangement style** (편곡 스타일) and press play (or the space bar).
   For files with several tracks, the **melody track** (멜로디 트랙) box on the left shows which track was used as the melody. If you hear the wrong line, pick the vocal or lead track there yourself. **Play original** (원곡 듣기) lets you compare with the source.
3. Changing a setting re-arranges the song on the spot. **New variation** (새 변주 만들기) gives a different improvisation with the same settings.
4. Click a bar in the piano roll or the chord chart to play from there.
5. **Save as MIDI** (MIDI로 저장) writes the instruments that are switched on as separate tracks: melody, comping, bass, and drums on GM channel 10.

Test MIDI files are in `samples/`.

## Arrangement styles

Picking a style switches the screen colors and resets tempo, swing, harmony and form to that style's defaults.

If the original tempo is outside the style's range, MusicGen counts the song in double time (slow songs played as swing or bossa nova) or half time (fast songs played as R&B, lo-fi or funk). That way the melody keeps its original real-time speed. Ballad is the exception: it slows the song down on purpose.

| Style | BPM | Rhythm and accompaniment | Instruments |
| --- | --- | --- | --- |
| Swing | 96–184 | Swung 8ths, Charleston comping, two-feel then walking bass, ride cymbal | Piano, upright bass |
| Bebop | 196–260 | Fast swing, short comping stabs, walking bass throughout, dense solos, altered dominants | Piano, upright bass |
| Ballad | 54–76 | Sustained and arpeggiated chords, half-note bass, brushes | Piano, upright bass |
| Bossa nova | 118–150 | Straight 8ths, two-bar clave rhythm, root–fifth bass, cross-stick | Piano, nylon guitar |
| R&B | 70–98 | 16th-note feel, backbeat, syncopated bass, add9 / m11 / 9sus4 chords, 16th pentatonic runs | Rhodes, electric bass |
| Lo-fi | 68–90 | Lazy swung-16th boom-bap drums, late snare, low-pass filter and vinyl crackle | Rhodes, sub bass |
| Funk | 94–118 | 16th hi-hats, ghost snares, octave-popping bass, staccato clavinet, dominant 9 chords | Rhodes, clavinet, electric bass |

## Settings

| Setting | What it does |
| --- | --- |
| Swing (스윙) | How late the off-beats land. Jazz styles swing 8th notes; R&B, lo-fi and funk swing 16th notes. 8th-note swing flattens automatically at fast tempos. |
| Improvisation (즉흥 정도) | How many ornaments, anticipations and bebop fills go into the theme, and how dense the solo is |
| Tempo (템포) | Starts at the original tempo fitted to the style's range |
| Harmony (화성) | **7th chords**: plain sevenths / **Tensions**: 9, 11, 13, b9 and so on / **Reharmonization**: added ii–V's, tritone substitutes, tonic substitutes |
| Form (구성) | **Theme only**: intro → theme → ending / **Theme + solo**: intro → theme → improvised solo → theme → ending (songs over 40 bars return with only the last 8 bars of the theme) |
| Bass (베이스) | Swing only: **Auto** (two-feel for the first theme, walking from the solo on) / **Walking** / **Two-feel** |

## How it works

1. **Analysis** (`js/analyze.js`)
   - Notes are snapped to a 16th or triplet grid. Odd bars such as an inserted 2/4 or 6/4 are padded so later downbeats stay aligned.
   - The tempo used is the one held for the longest time.
   - Each track gets a melody score based on:
     - how much of the song it plays in
     - whether it plays single notes
     - whether it sits in singing range
     - note density
     - instrument (voice, sax, flute and lead synths score higher; bass and pads score lower)
     - track name ("Lead vocal" or "Main" score higher; "Backing", "Rhythm" or "Base" score lower)
   - Gaps of more than 2 bars in the chosen track are filled from the next-best track.
   - The key is estimated with Krumhansl–Kessler profiles, and the chords for each bar with a Viterbi pass.
2. **Reharmonization** (`js/arrange.js`): chords become tension chords suited to the style. Substitutions are only used where they don't clash with the melody.
3. **Theme variation**: anticipations, chromatic approach notes, enclosures, blue-note slides, triplet turns, lines that fill long notes, and short piano answers where the melody rests.
4. **Improvised solo**: chord tones on strong beats. Phrases are built from 8th-note lines, arpeggios, triplets and quotes of motifs from the original melody, and they land on chord tones.
5. **Accompaniment**: rootless voicings with minimal voice-leading movement, played in each style's comping rhythm. Jazz styles use a walking bass and ride cymbal. The other styles use the bass and drum pattern tables in `js/styles.js`.
6. **Swing and humanizing**: off-beats are delayed, and timing and velocity get slight random variation.

The same settings and variation number always produce the same result.

## Limitations

- Melody detection is a guess. If it's wrong, choose the track under **melody track**. When both hands of a piano part are in one track, the highest note is taken as the melody.
- Only the melody and chords are kept; the original accompaniment (riffs, bass lines, interludes) is replaced. Songs whose identity is a backing riff will sound quite different from the original.
- Tempo changes within a song are ignored (the longest-held tempo is used). 3/4 songs are treated as jazz waltzes; every other meter is treated as 4/4.
- The ride, crash and open hi-hat cymbals, the brushes, the Rhodes and the clavinet are synthesized, not sampled.
- Style patterns are written for 4/4; 3/4 songs get simplified patterns.

## Files

```
index.html        Page
css/style.css     Styles
js/theory.js      Chord types, scales, key detection, seeded random numbers
js/styles.js      Style definitions (tempo, chord colors, ornament rates, comping/bass/drum patterns, instruments, colors)
js/analyze.js     MIDI → melody, key and chord analysis
js/arrange.js     Arrangement engine
js/demos.js       Demo songs
js/player.js      Tone.js playback, MIDI export
js/roll.js        Piano roll, chord chart
js/app.js         UI wiring
serve.py, run.sh  Local server
samples/          Test MIDI files
```
