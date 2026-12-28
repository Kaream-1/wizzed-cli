'use strict';
const fs = require('fs'), path = require('path');
const { makeProject } = require('../sample-project.js');
const { acceptBans } = require('../fake-agent.js');
const file = { schemaVersion: 1, id: 'p-1', title: 'First', component: 'app', goal: 'It works', exclusions: [], source: null, acceptance: [{ id: 'a1', statement: 'works', proof: 'check:unit' }],
  needs: [], touches: ['src/**'], environment: [], size: 'S', priority: 50, approved: true, unattended: false, waitsFor: null };
module.exports = {
  success: { words: ['run', 'p-1', '--dry'], prepare({ cwd, home }) { acceptBans(home, []); makeProject(cwd, (p, at) => { fs.mkdirSync(path.join(at, '.wizzed', 'packages'), { recursive: true }); fs.writeFileSync(path.join(at, '.wizzed', 'packages', 'p-1.json'), JSON.stringify(file)); }); } },
  failure: { words: ['run', 'p-1', '--dry'], exitCode: 4, code: 'NO_PACKAGE_FILE', prepare({ cwd }) { makeProject(cwd); } },
};
