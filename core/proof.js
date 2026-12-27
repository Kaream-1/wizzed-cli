'use strict';
// Missing kinds of proof (R2-43; Spec 01, section 5.10): a check of the project for each expected purpose, for every component. Which
// purposes are expected is data in schema/defaults.json. Wizzed's own scans do not count, because they do not know the project's code.
const fs = require('fs'), path = require('path');
const { componentOf } = require('./documents.js');
const { matches } = require('./paths.js');

const { expected: EXPECTED } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')).proof;

// What no check gives: [{ component, purpose, reason }]. reason is null, or why the profile leaves it out.
function missing(profile, files, components = profile.components.map(c => c.id)) {
  const own = Map.groupBy(files, f => componentOf(profile, f));
  const proves = (component, purpose) => profile.checks.some(c => c.purpose === purpose && (own.get(component) ?? []).some(f => c.when.some(pattern => matches(pattern, f))));
  return profile.components.filter(c => components.includes(c.id)).flatMap(c => EXPECTED.filter(purpose => !proves(c.id, purpose))
    .map(purpose => ({ component: c.id, purpose, reason: c.checksLeftOut?.find(x => x.purpose === purpose)?.reason ?? null })));
}

// The same for the components that a change touches.
const missingFor = (profile, files, paths) => missing(profile, files, [...new Set(paths.map(p => componentOf(profile, p)))]);

// The same for people: { warnings, lines }
function report(gaps) {
  const open = Map.groupBy(gaps.filter(g => g.reason === null), g => g.component);
  return {
    warnings: open.size ? [{ code: 'NO_PROOF', message: `No check of the project with these purposes: ${[...open].map(([c, list]) => `${c}: ${list.map(g => g.purpose).join(', ')}`).join('; ')}`,
      hint: 'Add a check to the profile, or give a reason under checksLeftOut' }] : [],
    lines: gaps.filter(g => g.reason !== null).map(g => `Left out in the profile: ${g.component}, proof of the kind ${g.purpose}: ${g.reason}`),
  };
}

module.exports = { missing, missingFor, report };
