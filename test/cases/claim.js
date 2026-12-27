'use strict';
const { makeProject } = require('../sample-project.js');
const { wz } = require('../helpers.js');
module.exports = {
  success: { words: ['claim', 'p-1'], prepare({ cwd, home }) { makeProject(cwd); return { env: { WZ_SESSION: 'one' } }; } },
  failure: {
    words: ['claim', 'p-1'], exitCode: 3, code: 'HELD',
    prepare({ cwd, home }) {
      makeProject(cwd);
      wz(['claim', 'p-1'], { cwd, home, env: { WZ_SESSION: 'one' } });
      return { env: { WZ_SESSION: 'two' } };
    },
  },
};
