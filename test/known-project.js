'use strict';
// For the tests of known findings: entries, and a commit on the target branch while the change waits on its own.
const { git } = require('./helpers.js');
const { FILE, placeKey } = require('../core/known-findings.js');

const dayFrom = days => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const entry = (id, source, key, more) => ({ id, source, key, severity: 'major', reason: 'Repaired with the next large update', until: dayFrom(30), secretReplacedAt: null, ...more });
const weak = (id, key, more) => entry(id, 'dependencies', key, more);
// `text`: the line that a scanner takes for a secret, or that a security pass names.
const secret = (id, file, text, more) => entry(id, 'secrets', `planted ${placeKey(file, [text])}`, { falseAlarm: true, ...more });
const hole = (id, file, text, more) => entry(id, 'security', placeKey(file, [text]), { claim: 'Anybody reads the sum of others', entry: 'Anybody, with the field "id"', ...more });
const listOf = (...entries) => JSON.stringify({ schemaVersion: 1, entries }, null, 1);

// Commits `files` on the target branch and comes back. The change does not get them.
function onTarget(p, files) {
  const branch = git(p.cwd, 'branch', '--show-current');
  git(p.cwd, 'checkout', '-q', 'main');
  try { return p.commit(files); } finally { git(p.cwd, 'checkout', '-q', branch); }
}
const leave = (p, ...entries) => onTarget(p, { [FILE]: listOf(...entries) });

module.exports = { FILE, dayFrom, entry, weak, secret, hole, listOf, onTarget, leave };
