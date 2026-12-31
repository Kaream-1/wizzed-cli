'use strict';
const fs = require('fs'), path = require('path');
const { makeProject } = require('../sample-project.js');
const { full, FILE } = require('../commission-project.js');
module.exports = {
  success: { words: ['commission', '--check'], prepare({ cwd }) { makeProject(cwd); fs.mkdirSync(path.join(cwd, '.wizzed'), { recursive: true }); fs.writeFileSync(path.join(cwd, FILE), JSON.stringify(full(c => { c.sources = []; }))); } },
  failure: { words: ['commission', '--status'], exitCode: 4, code: 'NO_COMMISSION', prepare({ cwd }) { makeProject(cwd); } },
};
