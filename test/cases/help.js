'use strict';
module.exports = {
  success: { words: ['--help'] },
  failure: { words: ['--help', 'no-such-command'], exitCode: 2, code: 'UNKNOWN_COMMAND' },
};
