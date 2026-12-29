'use strict';
const { makeProject } = require('../sample-project.js');
module.exports = {
  success: { words: ['release', '--exam'], prepare({ cwd }) { makeProject(cwd); } },
  failure: { words: ['release', '--exam', 'd1', '--start'], exitCode: 3, code: 'EXAM_NOT_PREPARED', prepare({ cwd }) { makeProject(cwd); } },
};
