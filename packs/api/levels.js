'use strict';
// How the engine for the comparison is started, in the pack and in its planted cases. It calls some losses a remark only, but somebody who
// is named can rely on them, so here they are warnings.
const fs = require('fs'), path = require('path');

const RAISED = ['response-optional-property-removed', 'response-optional-property-became-write-only', 'optional-response-header-removed', 'response-required-property-removed-with-deprecation', 'api-removed-with-deprecation', 'api-path-removed-with-deprecation'];

// The words after the two files. The engine would read settings from the folder where it runs, and a project could silence it there: so it
// gets empty ones of ours. It fetches nothing.
function words(folder) {
  const config = path.join(folder, 'own.yaml'), levels = path.join(folder, 'levels.txt');
  fs.writeFileSync(config, '{}\n'); fs.writeFileSync(levels, RAISED.map(id => `${id} warn\n`).join(''));
  return ['--config', config, '--severity-levels', levels, '--allow-external-refs=false', '--format', 'json'];
}

module.exports = { words };
