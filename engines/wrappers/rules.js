'use strict';
// Speaks with the engine "rules", ast-grep. A project writes each rule in the form of that program. Program code that a settings file of the
// project names is never loaded: that is its normal behaviour since 0.50, and the planted cases hold it.
const path = require('path');

const MUTE = 'ast-grep-ignore';

module.exports = {
  // A comment with this word silences a rule. `unmuted` gives the same text, with each letter where it was, in which it silences nothing.
  MUTE, unmuted: text => text.replaceAll(MUTE, 'x'.repeat(MUTE.length)),
  // One rule, over the folder it is started in. Only what Git leaves out stays out: a file ".ignore" could hide code from a rule.
  words: ({ rule }) => ['scan', '--rule', path.resolve(rule), ...['hidden', 'dot', 'exclude', 'global', 'parent'].flatMap(n => ['--no-ignore', n]), '--custom-languages=ignore', '--inspect', 'summary', '--json=compact'],
  // { found: [{ file, line, rule, text }], looked: number of files }. It throws if there is no whole answer.
  read({ stdout, stderr }) {
    const found = JSON.parse(stdout), looked = /scannedFileCount=(\d+)/.exec(stderr)?.[1];
    if (!Array.isArray(found) || looked === undefined) throw new Error('the answer is not whole');
    return { looked: +looked, found: found.map(f => ({ file: f.file.replaceAll('\\', '/').replace(/^\.\//, ''), line: f.range.start.line + 1, rule: f.ruleId, text: f.message })) };
  },
};
