'use strict';
module.exports = {
  success: { words: ['guard', 'claude', '--settings'] },
  failure: { words: ['guard', 'no-such-agent'], exitCode: 4, code: 'UNKNOWN_AGENT' },
};
