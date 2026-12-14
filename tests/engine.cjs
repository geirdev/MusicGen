for (const moduleName of ['theory', 'styles', 'analyze', 'editor', 'harmony', 'rhythm', 'arrange', 'piano', 'compose', 'sections', 'demos', 'eq', 'player', 'encode', 'transcribe', 'project', 'score', 'notation', 'roll']) {
  require('../js/' + moduleName + '.js');
}

module.exports = globalThis.JZ;
