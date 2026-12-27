'use strict';
module.exports = {
  success: { words: ['--guide'] },
  failure: { words: ['--guide', 'no-such-part'], exitCode: 2, code: 'WRONG_USE' },
};
