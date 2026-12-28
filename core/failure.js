'use strict';
// The failure classes of Spec 02, section 4.1, and what follows from each (E2-02, E2-03). What was counted stands in the journal as notes
// "failure@<n>", for one version of the package file over all claims, and begins again when the owner returns the package.
const fingerprint = require('./fingerprint.js');

const FAILURE = 'failure@';
// How often each class is answered before the package stops, and what answers it. F1 counts no attempt.
const LIMITS = { F1: 6, F2: 2, F3: 2, F4: 1 };
const PAUSES = { each: [1, 2, 4, 8, 16, 32].map(minutes => minutes * 60_000) };

// The notes that count now, the oldest first: [{ class, prints, message, next, diagnosis, run }]
function history(journals, name, file, since = 0) {
  return journals.filter(j => j.package === name).flatMap(j => j.entries).filter(e => e.action === 'record' && e.key.startsWith(FAILURE) && e.result.packageFile === file && Date.parse(e.at) > since)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.seq - b.seq).map(e => e.result);
}

// A diagnosis was due and is not there, for example because the run was stopped before it. Until it is there nothing is repaired once more (E2-03).
const due = past => past.findLastIndex(f => f.next === 'diagnose') > past.findLastIndex(f => f.diagnosis);

// What is to be done about one more failure. `past`: history(). `run`: only the waits of this run count, because a person started it anew. { do: "wait" | "session" | "repair" | "diagnose" | "stop", pause, why }
function answer(past, { class: kind, prints = [] }, run = null) {
  const count = c => past.filter(f => f.class === c).length, diagnosed = past.findLastIndex(f => f.diagnosis);
  const stop = why => ({ do: 'stop', why });
  if (kind === 'F1') {
    const waited = past.slice(past.findLastIndex(f => f.class !== 'F1') + 1).filter(f => f.run === run).length;
    return waited < LIMITS.F1 ? { do: 'wait', pause: PAUSES.each[Math.min(waited, PAUSES.each.length - 1)] } : stop(`${LIMITS.F1} waits did not help`);
  }
  // After a diagnosis there is one more build session with the new approach (section 4.1).
  if (diagnosed >= 0) {
    const later = past.slice(diagnosed + 1).filter(f => f.class === 'F3' || f.class === 'F2');
    if (kind === 'F3' || later.length >= 1) return stop('it failed again after the diagnosis');
  }
  if (kind === 'F2') return count('F2') < LIMITS.F2 ? { do: 'session' } : stop(`${count('F2') + 1} sessions did not finish`);
  if (kind !== 'F3') return stop(null);
  const twice = prints.some(p => past.some(f => f.class === 'F3' && f.prints?.includes(p)));
  return twice || count('F3') >= LIMITS.F3 ? { do: 'diagnose', why: twice ? 'the same failure happened twice' : `${LIMITS.F3} repairs did not help` } : { do: 'repair' };
}

// The same failure again is known by these, at another commit too: the check or the finding, and what it said.
const printsOfChecks = records => [...new Set(records.filter(r => r.result === 'failed' && r.fingerprint).map(r => `${r.check}:${r.fingerprint}`))].sort();
const printsOfFindings = findings => [...new Set(findings.map(f => `${f.path}:${fingerprint.of('review', f.claim)}`))].sort();

// What a session that did not finish means: { severe } for F7, or { failure }. One that was ended at a limit of the budget is no failure: the run stops (R4-08).
const classOf = s => s.excess ? { severe: true } : s.overBudget ? {} : { failure: { class: s.outcome === 'limit' || s.outside ? 'F1' : 'F2' } };

module.exports = { FAILURE, LIMITS, PAUSES, due, history, answer, classOf, printsOfChecks, printsOfFindings };
