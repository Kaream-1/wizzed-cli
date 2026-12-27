'use strict';
const { makeProject } = require('../sample-project.js');
module.exports = {
  success: { words: ['objective', '--status'], prepare({ cwd }) { makeProject(cwd); } },
  failure: { words: ['objective', '--check', 'obj-404'], exitCode: 2, code: 'NO_OBJECTIVE', prepare({ cwd }) { makeProject(cwd); } },
};
