'use strict';
// Three packages of one objective that failed in the same way (AR-05): then the approach is in question, and one diagnosis looks at all of them.
// Until it is there, no package begins or is repaired. What was looked at stands in the journal of the objective as a note "same-failure".
const { FAILURE } = require('./failure.js');

const SAME = 'same-failure', MOST = 3;
const notesOf = (journals, id) => journals.filter(j => j.claimId === null).flatMap(j => j.entries).filter(e => e.action === SAME && e.objective === id);

// { print, packages, messages } if a diagnosis is due, otherwise null. `more`: a failure that is not written down yet, { package, prints, message }
function due(journals, id, names, more = null) {
  const looked = notesOf(journals, id), found = new Map();
  const count = (name, prints = [], message, at) => { for (const p of prints) if (names.has(name) && !looked.some(n => n.result.print === p && n.at >= at)) found.set(p, (found.get(p) ?? new Map()).set(name, message)); };
  for (const j of journals.filter(x => names.has(x.package))) for (const e of j.entries) if (e.action === 'record' && e.key.startsWith(FAILURE) && e.result.class === 'F3') count(j.package, e.result.prints, e.result.message, e.at);
  if (more) count(more.package, more.prints, more.message, new Date().toISOString());
  const [print, members] = [...found].find(([, m]) => m.size >= MOST) ?? [];
  return print ? { print, packages: [...members.keys()], messages: [...members].map(([name, message]) => `${name}: ${message}`) } : null;
}

module.exports = { SAME, MOST, notesOf, due };
