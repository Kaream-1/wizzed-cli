'use strict';
const fs = require('fs'), path = require('path');
const { makeProject } = require('../sample-project.js');
module.exports = {
  success: { words: ['state'], prepare({ cwd }) { makeProject(cwd); } },
  failure: { words: ['state'], exitCode: 1, code: 'DIFFERENCE', prepare({ cwd }) { makeProject(cwd); fs.writeFileSync(path.join(cwd, 'new.txt'), 'new'); } },
};
