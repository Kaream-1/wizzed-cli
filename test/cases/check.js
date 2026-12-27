'use strict';
const fs = require('fs'), path = require('path');
const { makeProject } = require('../sample-project.js');
const prepare = js => ({ cwd }) => {
  makeProject(cwd, p => { p.checks[0].run = [process.execPath, '-e', js]; p.checks[0].needs = []; });
  fs.writeFileSync(path.join(cwd, 'new.txt'), 'new');
};
module.exports = {
  success: { words: ['check'], prepare: prepare('') },
  failure: { words: ['check'], exitCode: 1, code: 'CHECK_FAILED', prepare: prepare('process.exit(1)') },
};
