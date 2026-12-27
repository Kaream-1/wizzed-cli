'use strict';
// Speaks with the engine "workflows", zizmor. It stays without network, and settings of the project do not count: the change could
// bring them itself. It knows no agents; that question is answered in core/ci-agents.js.
const path = require('path');

const COUNTS = ['High', 'Medium'];

module.exports = {
  // The folder with the workflows. The usual persona is silent about "write-all"; remarks on style are "Low" and left out below. Marks in a text that ask to be left out do not count.
  words: ({ folder }) => ['--offline', '--persona', 'pedantic', '--no-config', '--no-ignores', '--no-progress', '--no-exit-codes', '--quiet', '--strict-collection', '--collect', 'all', '--format', 'json-v1', folder],
  // [{ file, line, rule, serious, text }], file as a path inside the folder. It throws if there is no whole answer.
  read(text, folder) {
    const found = JSON.parse(text);
    if (!Array.isArray(found)) throw new Error('the answer is not a list');
    return found.filter(f => !f.ignored && COUNTS.includes(f.determinations.severity)).map(f => {
      const at = f.locations.find(l => l.symbolic.kind === 'Primary') ?? f.locations[0], place = at.symbolic.key.Local;
      return { file: path.relative(folder, path.resolve(place.prefix ?? folder, place.verbatim_path ?? place.given_path)).split(path.sep).join('/'),
        line: at.concrete.location.start_point.row + 1, rule: f.ident, serious: f.determinations.severity === 'High', text: f.desc };
    });
  },
};
