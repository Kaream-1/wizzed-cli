'use strict';
const { claimedNow, node, SESSION, SCANNER } = require('../claimed-project.js');
const { packageFile, file } = require('../review-project.js');
const { wz } = require('../helpers.js');
// The packet starts no agent. Without a final check there is nothing to review.
const prepare = ready => ({ t }) => {
  const { cwd, home } = claimedNow(t, [node('unit', '')], { files: { 'src.txt': 'new\n', [file]: packageFile() } }), options = { cwd, home, env: SESSION, before: SCANNER };
  if (ready) wz(['check', '--final'], options);
  return options;
};
module.exports = {
  success: { words: ['review', '--packet'], prepare: prepare(true) },
  failure: { words: ['review', '--packet'], exitCode: 4, code: 'NOT_READY', prepare: prepare(false) },
};
