'use strict';
const { makeProject } = require('../sample-project.js');
const { git } = require('../helpers.js');
module.exports = {
  success: { words: ['next'], prepare({ cwd }) { makeProject(cwd); } },
  failure: { words: ['next'], exitCode: 2, code: 'NO_PROFILE', prepare({ cwd }) { git(cwd, 'init', '-q', '-b', 'main'); git(cwd, 'commit', '-q', '--allow-empty', '-m', 'first'); } },
};
