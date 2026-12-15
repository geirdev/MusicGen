# General MIDI playback

[GeneralUser GS 2.0.3](https://github.com/mrbumpy409/GeneralUser-GS/tree/684543d5e5efaef08d02be50dcda8d552478fa60) by S. Christian Collins is included unchanged with its [license](GeneralUser.LICENSE). The SHA-256 of `GeneralUser-GS.sf2` is `9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe`.

The AudioWorklet loads a browser bundle of [spessasynth_core](https://github.com/spessasus/spessasynth_core) by Spessasus. It includes [stb-vorbis](https://github.com/spessasus/stb-vorbis) with the public domain stb_vorbis decoder and [fflate](https://github.com/101arrowz/fflate). See [Apache 2.0](Apache-2.0.LICENSE) for the first two packages and [MIT](fflate.LICENSE) for fflate.

The [midi-file](https://github.com/carter-thaxton/midi-file) reader and writer by Carter Thaxton preserve channel events. See [MIT](midi-file.LICENSE).

## Rebuild the browser bundles

Both bundles are minified with esbuild. The synth is exposed on the AudioWorklet global scope. To reproduce them in an empty directory, run the commands below and copy the two JavaScript files into this directory.

```sh
npm install --ignore-scripts --no-save esbuild@0.28.2 spessasynth_core@4.4.16 stb-vorbis@0.0.8 fflate@0.8.3 midi-file@1.2.4
echo 'export { SpessaSynthProcessor, SoundBankLoader } from "spessasynth_core";' | node_modules/.bin/esbuild --bundle --format=iife --global-name=MusicGenSynth --supported:template-literal=false --minify --outfile=spessasynth.js
echo 'globalThis.MusicGenSynth = MusicGenSynth;' >> spessasynth.js
node_modules/.bin/esbuild node_modules/midi-file/index.js --bundle --format=iife --minify --global-name=MidiFile --outfile=midi-file.js
```
