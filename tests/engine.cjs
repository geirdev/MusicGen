for (const moduleName of ['theory', 'styles', 'analyze', 'arrange', 'piano', 'compose', 'demos', 'eq', 'player', 'transcribe']) {
  require('../js/' + moduleName + '.js');
}

module.exports = globalThis.JZ;
