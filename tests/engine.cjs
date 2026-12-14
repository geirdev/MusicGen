for (const moduleName of ['theory', 'styles', 'analyze', 'editor', 'arrange', 'piano', 'compose', 'sections', 'demos', 'eq', 'player', 'transcribe', 'project', 'score']) {
  require('../js/' + moduleName + '.js');
}

module.exports = globalThis.JZ;
