'use strict';
// Writes a decision of the owner (Spec 02, section 3.3; R2-20, R2-21). This is the only place that does, for every type of decision, so
// no command can forget the person or the qualified reviewer. Records are only added; a later one about the same thing counts more.
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { createFile } = require('./files.js');
const { OWNER, parseDecision } = require('./approval.js');
const { sha256 } = require('./records.js');
const terminal = require('./terminal.js');

const ANSWERS = ['accept', 'return', 'reject'];
// Why a package goes back or ends (Spec 02, section 3.11). The owner chooses one, and may add own words behind a colon.
const REASONS = ['wrong-behaviour', 'incomplete', 'not-wanted', 'poor-quality', 'too-large', 'unclear-page', 'other'];
const split = text => { const [, reason, words] = /^\s*([a-z-]+)\s*(?::\s*([\s\S]*))?$/.exec(text) ?? []; return REASONS.includes(reason) ? { reason, words: words?.trim() || null } : null; };
// { reason, words } of a stored decision. An older one holds only words, and nobody guesses the reason.
const reasonOf = d => REASONS.includes(d.details?.reason) ? { reason: d.details.reason, words: split(d.reason ?? '')?.words ?? null } : { reason: 'unavailable', words: d.reason?.trim() || null };
function chosen(decision, text) {
  if (decision === 'accept') return null;
  const found = split(text);
  if (!found) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${decision}" needs one of these reasons: ${REASONS.join(', ')}`, '--reason <reason>, or with your own words: --reason "<reason>: <text>"');
  return found.reason;
}

const person = () => terminal.required('decide for the owner', 'The owner decides, in a terminal. An agent prepares the page: wz review --page');

// Whether this answer could be recorded. `level` is the class; of a milestone it is the highest of its packages.
function allowed({ decision, level, reviewer, reason }) {
  if (decision !== 'accept' && !reason) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${decision}" needs a reason, so that the next session knows what to do`, '--reason "<text>"');
  if (decision === 'accept' && level === 'protected' && !reviewer) throw new WzError(EXIT.refused, 'REVIEWER_MISSING', 'A protected change counts only with the name of the qualified person who looked at it', '--reviewer "<name>"');
}

// Shows `page`, asks the person and stores the answer. { record, file }
async function decide({ project, type, name = null, commit, level = null, decision, reviewer = null, reason = '', details }, page) {
  person();
  allowed({ decision, level, reviewer, reason });
  terminal.tell(page);
  const began = performance.now();
  if (!await terminal.agrees(`Record "${decision}" for ${commit.slice(0, 12)}?`)) throw new WzError(EXIT.refused, 'NOT_AGREED', 'Nothing was recorded');
  const at = new Date().toISOString();
  const record = { schemaVersion: 1, type, project, package: name, commit, class: level, decision, by: OWNER, qualifiedReviewer: reviewer, reason, at, secondsOnPage: Math.round((performance.now() - began) / 1000), details };
  const text = JSON.stringify(record), file = home('records', 'decisions', project, `${at.replaceAll(':', '-')}-${type}-${commit.slice(0, 12)}-${randomBytes(4).toString('hex')}-${sha256(text).slice(0, 16)}.json`);
  parseDecision(text, 'decision');
  createFile(file, text);
  return { record, file };
}

module.exports = { ANSWERS, REASONS, chosen, reasonOf, person, allowed, decide };
