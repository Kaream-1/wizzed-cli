'use strict';
// The class of a change (Spec 01, section 6): how much proof and review it needs. It follows from the change, the profile of
// the target branch and schema/defaults.json alone. No command and no option can lower it (R2-10).
const fs = require('fs'), path = require('path');
const { matches } = require('./paths.js');
const { placesOf } = require('./product-plan.js');

const ORDER = ['ordinary', 'careful', 'protected'];
const defaults = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')).classes;

const planPaths = profile => { const { scope, specification, index } = placesOf(profile); return [...[scope, specification].flatMap(p => [p, `${p}.md`, `${p}/**`]), index]; };

// `weakened`: what core/weakened.js found (R2-13).
// { class, reasons: [{ class, rule, paths }] }. Every rule that applies is named, the highest one wins.
// `fits(pattern, path)`: for a plan the paths are patterns too, and then every file that they can name has to fit.
function classify(profile, paths, weakened = [], fits = matches) {
  const usual = defaults(), reasons = [];
  const touched = patterns => paths.filter(p => patterns.some(pattern => fits(pattern, p)));
  const apply = (level, rule, found) => { if (found.length) reasons.push({ class: level, rule, paths: found }); };
  // A fact without paths concerns the whole project.
  const concerned = fact => { const linked = profile.factPaths[fact]; return linked?.length ? touched(linked) : paths; };

  apply('careful', 'careful in every project', touched(usual.careful));
  apply('careful', 'classes.careful', touched(profile.classes.careful));
  // Everything in such a list comes from outside: a new part, or another version of one (R2-12).
  apply('careful', 'dependencies', touched(usual.dependencies));
  apply('careful', 'copied-in component', touched(usual.copied)); // Its record, third-party.json, is careful in every project (R2-36).
  apply('careful', 'weakened tests', [...new Set(weakened.map(w => w.file))]);
  apply('protected', 'protected in every project', touched(usual.protected));
  apply('protected', 'ci.paths', touched(profile.ci.paths));
  apply('protected', 'workplace', touched(profile.workplacePaths ?? (profile.workplace ? [profile.workplace] : []))); // R4-25: the file, and what it builds from.
  apply('protected', 'product plan', touched(planPaths(profile))); // R3-44: only the owner changes what will be built.
  apply('protected', 'classes.protected', touched(profile.classes.protected));
  // A pack can only raise a class (core/packs.js). A rule that looks at the change itself counts with its answer, so not for a plan.
  for (const rule of profile.packRules ?? []) if (!rule.asks || rule.says) apply(rule.class, `pack ${rule.pack}${rule.says ? `: ${rule.says}` : ''}`, touched(rule.when));
  for (const [fact, value] of Object.entries(profile.facts)) {
    if (value === 'yes' || value === 'several') apply('protected', `facts.${fact} is ${value}`, concerned(fact));
  }
  let level = Math.max(0, ...reasons.map(r => ORDER.indexOf(r.class)));

  // One step for all unknown facts together, after the other rules (R2-09).
  const unknown = Object.keys(profile.facts).filter(f => profile.facts[f] === 'unknown').map(fact => [fact, concerned(fact)]).filter(([, found]) => found.length);
  if (unknown.length) level = Math.min(level + 1, ORDER.length - 1);
  for (const [fact, found] of unknown) apply(ORDER[level], `facts.${fact} is unknown: one step higher`, found);
  return { class: ORDER[level], reasons };
}

// Which of these files are protected because of where they lie (R2-39): by a path of a rule, or of a fact that names its paths. A fact about the
// whole project names no file, and a rule of a pack that looks at the change itself says nothing about a file outside of it.
function protectedOf(profile, paths) {
  const facts = Object.fromEntries(Object.entries(profile.facts).filter(([fact, value]) => value !== 'unknown' && profile.factPaths[fact]?.length));
  const found = classify({ ...profile, facts, packRules: (profile.packRules ?? []).filter(r => !r.asks) }, paths).reasons.filter(r => r.class === 'protected').flatMap(r => r.paths);
  return paths.filter(p => found.includes(p));
}

module.exports = { classify, protectedOf };
