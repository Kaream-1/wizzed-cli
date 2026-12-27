'use strict';
const path = require('path');
const { entry } = require('../sample-release.js');
const prepare = engines => () => ({ before: ['--require', path.join(__dirname, '..', 'fake-engines.js')], env: { TEST_ENGINES: JSON.stringify({ schemaVersion: 1, engines }) } });
module.exports = {
  success: { words: ['doctor'], prepare: prepare([]) },
  failure: { words: ['doctor'], exitCode: 1, code: 'ENGINE_MISSING', prepare: prepare([entry()]) },
};
