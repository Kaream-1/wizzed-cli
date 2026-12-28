'use strict';
// What the journal says about the last run: where a package stopped, and whether the person knows what the last session did to the settings of Git.
const { EXIT, WzError } = require('./envelope.js');
const { leadingSettings, digestOf, lastSession } = require('./git-settings.js');
const journal = require('./journal.js');
const { FAILURE } = require('./failure.js');

const SEEN = 'settings@'; // Begins the key of the note that the person was told about settings.
const entriesOf = (journals, claimId) => journals.filter(j => j.claimId === claimId).flatMap(j => j.entries);

// Where the last holding of a package stopped: { next, collected, stop, uncommitted }. `collected`: what its session left was looked at.
// Only a session that builds leaves work. One that reviews or diagnoses changes nothing here, also if it was cut off.
function lastOf(entries) {
  let now = { next: 'session', collected: false, stop: null, uncommitted: null };
  for (const e of entries) {
    if (e.action === 'session-start') { if ((e.result?.step ?? 'build') === 'build') now = { ...now, next: e.phase === 'result' && e.exitCode === EXIT.done && e.result?.outcome !== 'changed' ? 'check' : 'session', collected: false, stop: null }; }
    else if (e.action === 'push' || e.action === 'check') now.collected = true;
    // A result that failed is repaired or diagnosed, and not checked or reviewed once more: that would count as the same failure twice.
    else if (e.action === 'record' && e.key.startsWith(FAILURE)) { if (e.result.class === 'F3') now = { ...now, next: 'session', collected: true, stop: { code: e.result.code ?? 'NOT_READY', message: e.result.message } }; }
    else if (e.action === 'record' && e.phase === 'result' && e.exitCode === EXIT.done) { const { next, collected, stop, uncommitted } = e.result; now = { next, collected, stop, uncommitted }; }
  }
  return now;
}

// Whether the settings of the project are not those from before its last session, and nobody looked: it was cut off or did not finish.
// Until the person was told, wz asks no remote repository, because such a setting can name a program for the way there.
function unseen(journals, settings) {
  const last = lastSession(journals), now = digestOf(settings);
  if (!last || last.settings === now || lastOf(entriesOf(journals, last.claimId)).collected) return false;
  return !journals.some(j => j.entries.some(e => e.action === 'record' && e.key === SEEN + now && e.at > last.at));
}
// Tells the person once: with the next start these settings count as seen. `where`: whose journal keeps that.
async function tell(where, settings, more = {}, message = 'Settings of Git in this project changed since the last session began, and that session did not end in order') {
  await journal.append(where, { action: 'record', key: SEEN + digestOf(settings), phase: 'note', ...more });
  return new WzError(EXIT.refused, 'GIT_SETTINGS_CHANGED', message, 'Look at them with git config --local --includes --list. With the next start you accept them');
}
// The present settings. Throws, once, if the person has to see them first.
async function seenSettings(root, journals, where, more) {
  const settings = await leadingSettings(root);
  if (unseen(journals, settings)) throw await tell(where, settings, more);
  return settings;
}

module.exports = { entriesOf, lastOf, unseen, tell, seenSettings };
