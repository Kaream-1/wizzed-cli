'use strict';
// The fingerprint of a failure (Spec 02, section 4.1): the name of what failed, and the first lines of its output that speak of an error, without
// numbers and paths. So the same failure is known again at another commit, on another computer and after the log is gone.
const { createHash } = require('crypto');

const LINES = 3, SPEAKS = /error|fail|exception|not ok|assert|expected|panic|refused|denied|cannot|missing/i, NOTHING = /\b(0|no) (errors?|fail\w*)\b|\b(errors?|fail\w*):? 0\b/i;

const plain = line => line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[^\s"'`()<>[\]]*[\\/][^\s"'`()<>[\]]*/g, ' ').replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{7,}\b/gi, ' ').replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

// `name`: the check, or "review" or "session". `text`: its output, the claim of a finding, or a reason
function of(name, text) {
  const all = text.split(/\r?\n/).filter(l => plain(l)), about = all.filter(l => SPEAKS.test(l) && !NOTHING.test(l));
  const lines = (about.length ? about.slice(0, LINES) : all.slice(-LINES)).map(plain);
  return createHash('sha256').update([name, ...lines].join('\n')).digest('hex').slice(0, 16);
}

module.exports = { of };
