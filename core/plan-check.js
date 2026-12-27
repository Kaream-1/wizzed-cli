'use strict';
// The check of a plan (Spec 03, section 3.2; E3-02) and the border of a mandate (R1-09). It judges only what code can know: whether the
// packages are a good way to the outcome is the work of the plan session and of the owner.
const { classify } = require('./class.js');
const { covers } = require('./patterns.js');
const { interfaceFile } = require('./objectives.js');

const CLASSES = ['ordinary', 'careful', 'protected'], PER_MILESTONE = 5;
const listed = list => list.map(x => `"${x}"`).join(', ');

// Why a package is not inside a mandate: a list of sentences, empty if it is.
// The class in the plan is an estimate. Where all files of a named path have a higher class by the rules of the project, that class counts,
// so a low estimate cannot open a protected area (the mandate never widens the profile).
function outside(mandate, pack, profile) {
  const found = [], strange = pack.touches.filter(t => !covers(mandate.paths, t));
  if (!pack.touches.length) found.push('it names no paths, so nobody can say what it would change');
  if (strange.length) found.push(`${listed(strange)} ${strange.length === 1 ? 'is' : 'are'} not inside the paths of the mandate (${listed(mandate.paths)})`);
  const sure = classify(profile, pack.touches, [], (pattern, touch) => covers([pattern], touch));
  const level = CLASSES[Math.max(CLASSES.indexOf(pack.class), CLASSES.indexOf(sure.class))], rules = sure.reasons.filter(r => r.class === level);
  if (CLASSES.indexOf(level) > CLASSES.indexOf(mandate.maxClass)) {
    found.push(`it is ${level}${level === pack.class ? '' : `, although the plan says ${pack.class} (${rules.map(r => r.rule).join(', ')})`}, and the mandate allows at most ${mandate.maxClass}`);
  } else if (level === 'protected') {
    const allowed = t => covers(mandate.protectedPaths, t), more = [...new Set(rules.flatMap(r => r.paths))].filter(t => !allowed(t));
    if (more.length) found.push(`${listed(more)} ${more.length === 1 ? 'is' : 'are'} protected, but not among protectedPaths`);
    else if (!pack.touches.some(allowed)) found.push('it is protected, but none of its paths lies inside protectedPaths');
  }
  return found;
}

// A way through the needs that comes back to where it began, or null. `needs`: id → list of ids
function cycle(needs) {
  const done = new Set();
  for (const start of needs.keys()) {
    const way = [], open = [[start, 0]];
    while (open.length) {
      const top = open.at(-1), [id, i] = top;
      if (i === 0) {
        if (way.includes(id)) return [...way.slice(way.indexOf(id)), id];
        if (done.has(id)) { open.pop(); continue; }
        way.push(id);
      }
      const next = needs.get(id)?.[i];
      if (next === undefined) { done.add(id); way.pop(); open.pop(); } else { top[1]++; open.push([next, 0]); }
    }
  }
  return null;
}

// The build order (R3-52): a package stands below all it needs, needs none of a later milestone, and waits for a whole milestone only with a
// reason in brackets. Whether a milestone is meant is told by its ID or by the word in "waitsFor".
function orderFaults(plan, fault) {
  // Of two packages with one ID the first counts. That there are two is a fault of its own.
  const places = new Map(plan.milestones.flatMap((m, i) => m.packages.map((p, j) => [p.id, { i, j, m: m.id }])).reverse()), names = plan.milestones.map(m => m.id);
  plan.milestones.forEach((m, i) => m.packages.forEach((p, j) => {
    const here = `milestones[${i}].packages[${j}]`;
    p.needs.forEach((n, k) => {
      const q = places.get(n);
      if (q && q.i > i) fault(`${here}.needs[${k}]`, `${p.id} needs ${n} of the later milestone ${q.m}`);
      else if (q && q.i === i && q.j > j) fault(`${here}.needs[${k}]`, `${p.id} stands above ${n}, which it needs`);
    });
    const said = (p.waitsFor ?? '').replace(/\([^()]*\w[^()]*\)/g, '\0');
    if (!said.includes('\0') && (/\bmilestones?\b/i.test(said) || said.split(/[^\w.-]+/).some(w => names.includes(w)))) fault(`${here}.waitsFor`, `${p.id} waits for a whole milestone without a reason: "${p.waitsFor}"`);
  }));
}

const packagesOf = plan => plan.milestones.flatMap(m => m.packages);

// Packages of the project that do not belong to the plan of this objective: id → { place, needs }. `known` comes from approval.js
const elsewhere = (known, id) => new Map(known.packages.filter(p => p.objective !== id).map(p => [p.package, { place: p.objective ? `the plan of ${p.objective}` : `.wizzed/packages/${p.package}.json`, needs: p.value?.needs ?? [] }]));

// Every fault of a plan: [{ path, message }]
//   elsewhere    packages of the project that are not in this plan: id → { place, needs }
//   interfaces   names of the interface contracts that exist where the plan lies
function check(plan, contract, { profile, elsewhere = new Map(), interfaces = [] }) {
  const found = [], fault = (place, message) => found.push({ path: place, message }), items = contract.acceptance.map(a => a.id), all = packagesOf(plan);
  const needs = new Map([...[...elsewhere].map(([id, e]) => [id, e.needs]), ...all.map(p => [p.id, p.needs])]);
  const behind = id => { const seen = new Set(), open = [id]; for (const x of open) for (const n of needs.get(x) ?? []) if (!seen.has(n)) { seen.add(n); open.push(n); } return seen; };

  plan.milestones.forEach((m, i) => {
    const at = `milestones[${i}]`;
    if (plan.milestones.findIndex(x => x.id === m.id) < i) fault(`${at}.id`, `"${m.id}" is already used`);
    m.covers.forEach((c, j) => { if (!items.includes(c)) fault(`${at}.covers[${j}]`, `the contract has no acceptance item "${c}"`); });
    if (m.packages.length > PER_MILESTONE) fault(`${at}.packages`, `has ${m.packages.length} packages, at most ${PER_MILESTONE} are allowed`);
    if (m.detail === 'full') for (const c of m.covers) {
      if (items.includes(c) && !m.packages.some(p => p.acceptance.some(a => a.id === c))) fault(`${at}.packages`, `no package has a criterion "${c}", so nobody works on this acceptance item`);
    }
    m.packages.forEach((p, j) => {
      const here = `${at}.packages[${j}]`;
      if (all.indexOf(p) !== all.findIndex(x => x.id === p.id)) fault(`${here}.id`, `"${p.id}" is already used in this plan`);
      if (elsewhere.has(p.id)) fault(`${here}.id`, `"${p.id}" is already used: ${elsewhere.get(p.id).place}`);
      p.acceptance.forEach((a, k) => { if (p.acceptance.findIndex(x => x.id === a.id) < k) fault(`${here}.acceptance[${k}].id`, `"${a.id}" is already used`); });
      if (!profile.components.some(c => c.id === p.component)) fault(`${here}.component`, `the profile has no component "${p.component}"`);
      if (p.size === 'L') fault(`${here}.size`, `${p.id} is larger than M. Split it`);
      p.needs.forEach((n, k) => { if (!needs.has(n)) fault(`${here}.needs[${k}]`, `there is no package "${n}"`); });
      for (const reason of outside(contract.mandate, p, profile)) fault(here, `${p.id} is outside the mandate: ${reason}`);
      (p.interfaces ?? []).forEach((name, k) => {
        if (interfaces.includes(name)) return;
        const makers = all.filter(x => x.touches.includes(interfaceFile(name))).map(x => x.id), before = behind(p.id);
        if (!makers.length) fault(`${here}.interfaces[${k}]`, `there is no ${interfaceFile(name)}, and no package names it in "touches"`);
        else if (!makers.includes(p.id) && !makers.some(x => before.has(x))) fault(`${here}.interfaces[${k}]`, `${interfaceFile(name)} comes from ${makers.join(', ')}, so ${p.id} must need it`);
      });
    });
  });
  for (const id of items) if (!plan.milestones.some(m => m.covers.includes(id))) fault('milestones', `no milestone covers the acceptance item "${id}"`);
  if (all.length > contract.mandate.maxPackages) fault('milestones', `there are ${all.length} packages, and the mandate allows ${contract.mandate.maxPackages}`);
  const round = cycle(needs);
  if (round) fault('milestones', `packages need each other in a circle: ${round.join(' → ')}`);
  else orderFaults(plan, fault);
  return found;
}

module.exports = { check, outside, cycle, packagesOf, elsewhere };
