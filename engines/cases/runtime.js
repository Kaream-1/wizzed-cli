'use strict';
// What wz needs from its runtime. The full proof is the test set, run with the new version.
const path = require('path');
module.exports = {
  find(run) {
    const cli = path.join(__dirname, '..', '..', 'core', 'cli.js');
    return [JSON.parse(run([cli, '--version', '--json'])).ok && 'wz starts', run([cli, '--help']).includes('wz check') && 'wz lists its commands'].filter(Boolean);
  },
};
