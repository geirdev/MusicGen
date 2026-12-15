const fs = require('node:fs');
globalThis.MidiFile = require('node:vm').runInNewContext(fs.readFileSync(require.resolve('../vendor/gm/midi-file.js'), 'utf8') + ';MidiFile');
for (const moduleName of ['theory', 'styles', 'analyze', 'midi', 'editor', 'harmony', 'rhythm', 'arrange', 'piano', 'compose', 'sections', 'demos', 'eq', 'studio', 'player', 'encode', 'transcribe', 'project', 'score', 'notation', 'roll']) {
  require('../js/' + moduleName + '.js');
}

module.exports = globalThis.JZ;
