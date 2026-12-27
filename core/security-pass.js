'use strict';
// Whether a change needs a security pass, and why (R2-28). Protected changes always do, ordinary ones never. A careful one does if it names
// something of a topic in schema/defaults.json. Code decides it from the change, so that no author and no reviewer can leave it out.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { skill } = require('./skill.js');
const { review: { security: { topics } } } = require('../schema/defaults.json');
const { matches } = require('./paths.js');
const { isGenerated } = require('./review-packet.js');

// "resetPassword" and "reset-password" are both the words "reset password", also in capital letters.
const plain = text => ` ${text.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;

// The added and removed lines of a file. Before the first "@@" stands only its head.
function changedLines(text) {
  const at = text.search(/^@@ /m);
  return at < 0 ? '' : text.slice(at).split('\n').filter(l => l[0] === '+' || l[0] === '-').map(l => l.slice(1)).join('\n');
}

// `files`: from review-packet.js, `difference`. Returns [{ rule, paths }]; empty: no pass is needed.
function reasons(level, files, profile) {
  if (level === 'protected') return [{ rule: 'the change is protected', paths: files.map(f => f.path) }];
  if (level !== 'careful') return [];
  const documents = (profile.documents ?? []).flatMap(d => d.paths);
  // Generated files are full of such words, and no reviewer sees them. The scanners look at them.
  const read = files.filter(f => !isGenerated(f.path) && !documents.some(p => matches(p, f.path))).map(f => ({ path: f.path, words: plain(`${f.path}\n${f.from ?? ''}\n${changedLines(f.text)}`) }));
  return Object.entries(topics).map(([topic, words]) => ({ rule: `it touches ${topic}`, paths: read.filter(f => words.some(w => f.words.includes(` ${w} `))).map(f => f.path) })).filter(r => r.paths.length);
}

// The texts of the two sessions, and what the first one says it does not look at. That list stands in the text itself, so what the reviewer
// is told and what the record says cannot differ (R2-30).
const LIMITS = '## What this review does not look at';
function leftOutOf(text) {
  const part = text.split(/\r?\n/), from = part.findIndex(l => l.trim() === LIMITS), found = [];
  for (const line of from < 0 ? [] : part.slice(from + 1)) {
    if (/^#/.test(line)) break;
    if (/^- /.test(line)) found.push(line.slice(2).trim());
    else if (found.length && /^\s+\S/.test(line)) found[found.length - 1] += ` ${line.trim()}`;
  }
  if (!found.length) throw new WzError(EXIT.notReady, 'NO_LIMITS_NAMED', `The text of the security pass has no list under "${LIMITS}", so nobody could say what was not checked`);
  return found;
}
function texts(find = skill('security'), refute = fs.readFileSync(path.join(__dirname, '..', 'skills', 'security', 'refute.md'), 'utf8').trim()) {
  return { find, refute, leftOut: leftOutOf(find) };
}

module.exports = { reasons, texts, leftOutOf };
