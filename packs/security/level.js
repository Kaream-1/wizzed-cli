'use strict';
// How the component stands against the level of OWASP ASVS that the owner chose (R6-25). Only numbers: the text of the standard is not ours to copy.
const fs = require('fs'), path = require('path');
const { ALL, FILE, VERSION } = require('./settings.js');

const ASKS = ['sign-in', 'personal-data', 'payments']; // With one of these the owner chooses a level. Public access alone needs none (R6-35).
const PROFILE = 'wizzed.json', SHOWN = 20;

// The traits of the component in this folder, from the profile of the project around it.
function traitsOf(folder) {
  const here = fs.realpathSync(folder);
  let root = here;
  while (!fs.existsSync(path.join(root, PROFILE))) { const up = path.dirname(root); if (up === root) throw new Error(`no ${PROFILE} lies above this folder, so nobody knows what this component is`); root = up; }
  const own = path.relative(root, here).replaceAll('\\', '/') || '.', same = p => (path.posix.normalize(p.replaceAll('\\', '/')).replace(/\/$/, '') || '.') === own;
  const found = JSON.parse(fs.readFileSync(path.join(root, PROFILE), 'utf8').replace(/^\uFEFF/, '')).components.filter(c => same(c.path));
  if (!found.length) throw new Error(`${PROFILE} names no component in ${own}`);
  return [...new Set(found.flatMap(c => c.traits ?? []))];
}

const some = list => list.length > SHOWN ? `${list.slice(0, SHOWN).join(', ')} and ${list.length - SHOWN} more` : list.join(', ');

// { faults, notes, last }. An open requirement is no fault: the project says so, and here it is counted.
function stand(folder, settings, traits) {
  const why = traits.filter(t => ASKS.includes(t));
  if (settings?.level === undefined) return why.length
    ? { faults: [`no level of OWASP ASVS is chosen, and this component has ${why.join(', ')}. The owner chooses 1, 2 or 3, and it stands as "level" in ${FILE}`], notes: [] }
    : { faults: [], notes: [], last: 'no level of OWASP ASVS is needed: this component has no sign-in, no personal data and no payments' };
  const { level, requirements = [] } = settings, wanted = [...ALL].filter(([, l]) => l <= level).map(([id]) => id), given = new Map(requirements.map(r => [r.id, r]));
  const is = state => wanted.filter(id => given.get(id)?.state === state), proven = is('proven'), silent = wanted.filter(id => !given.has(id)), open = is('open'), higher = requirements.filter(r => ALL.get(r.id) > level);
  const isFile = p => fs.statSync(path.join(folder, p), { throwIfNoEntry: false })?.isFile();
  return {
    faults: requirements.filter(r => r.state === 'proven' && !isFile(r.proof)).map(r => `${r.id} is called proven by ${r.proof}, and there is no such file`),
    notes: [...open.length ? [`open: ${some(open)}`] : [], ...silent.length ? [`nobody has answered yet: ${some(silent)}`] : [], ...higher.length ? [`above the chosen level, so not counted: ${some(higher.map(r => r.id))}`] : []],
    last: `ASVS ${VERSION}, level ${level}: ${proven.length} of ${wanted.length} proven, ${is('not-applicable').length} not applicable, ${open.length + silent.length} open`,
  };
}

module.exports = { ASKS, traitsOf, stand };
