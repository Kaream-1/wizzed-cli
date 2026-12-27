'use strict';
const { makeProject } = require('../sample-project.js');
module.exports = {
  success: { words: ['profile'], prepare({ cwd }) { makeProject(cwd); } },
  failure: {
    words: ['profile', '--check'], exitCode: 4, code: 'NEED_ABSENT',
    prepare({ cwd }) { makeProject(cwd, p => { p.needs.gone = { probe: ['no-such-program'], match: '' }; }); },
  },
};
