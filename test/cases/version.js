'use strict';
module.exports = {
  success: { words: ['--version'] },
  failure: { words: ['--version', 'extra'], exitCode: 2, code: 'WRONG_USE' },
};
