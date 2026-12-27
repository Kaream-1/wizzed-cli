'use strict';
const { makeProject } = require('../sample-project.js');
module.exports = {
  success: { words: ['plan', '--status'], prepare({ cwd }) { makeProject(cwd); } },
  failure: { words: ['plan', '--check'], exitCode: 2, code: 'NO_PRODUCT_PLAN', prepare({ cwd }) { makeProject(cwd); } },
};
