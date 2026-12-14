# Studio recordings

MusicGen ships selected individual instrument recordings for local playback and rendering. They are stored as 44.1 kHz variable-bitrate MP3 files. The app fetches only the pitches, dynamics and takes used in the arrangement.

| Files | Recording and source revision | License |
| --- | --- | --- |
| `c5/`, `release/` | [Salamander Grand Piano V3](https://github.com/sfzinstruments/SalamanderGrandPiano/tree/3382bf9496bba2486f5ab0de55a264d1dfc38404) by Alexander Holm, [original library](https://archive.org/details/SalamanderGrandPianoV3), SFZ remap by kinwie | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `bass/` | [Meatbass](https://github.com/sfzinstruments/karoryfer.meatbass/tree/ac9e859564bda286ab5ec672d00ff1aa2fef2895) by Karoryfer Samples | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `kit/` | [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums/tree/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc) by Versilian Studios and Karoryfer Samples, played by Austin McMahon | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

The grand piano was recorded on a Yamaha C5. MusicGen uses six of the sixteen stereo velocity layers, the recorded release resonances, the retuned pitch table and adjusted onset offsets. The upright bass uses two pizzicato layers and two takes per pitch with small tuning corrections. The drum kit uses three takes per dynamic level, mixing the stereo overheads with close microphones for kick, snare and cross-stick. All sounds were trimmed, level matched, high-pass filtered, faded and re-encoded for this project.

When crediting the piano in a recording, include “Salamander Grand Piano V3 by Alexander Holm, adapted for MusicGen” with the source and CC BY 3.0 links above.

## Rebuilding the samples

This step is optional. Place the three source trees at the revisions above in a common folder, with the names `SalamanderGrandPiano`, `karoryfer.meatbass` and `virtuosity_drums`. From the project root, use Python 3 with NumPy and SoundFile and an FFmpeg build that includes libmp3lame.

```sh
python3 tools/prepare_studio.py /path/to/source/folder
```
