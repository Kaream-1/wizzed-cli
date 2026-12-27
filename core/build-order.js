'use strict';
// The build order of a product plan (Spec 03, section 3.12; R3-52), worked out from the columns "Step" and "Needs" of its packages.
// A need is an ID ("05", "02 to 04", "WP1.05"), "all (reason)", "every package of Phases 1 to 5 (reason)", or a condition in words such as
// "O6" or "a second device". What stands after "; to finish:" does not hold back the start, only the end.
const name = (phase, n) => `WP${phase}.${String(n).padStart(2, '0')}`;

// The reasons in brackets are taken out first, so that a comma in them does not end a need.
const split = text => {
  const reasons = [], bare = text.replace(/\(([^()]*)\)/g, (x, r) => `<${reasons.push(r) - 1}>`);
  return bare.split(',').map(t => t.trim()).filter(Boolean).map(t => {
    const reason = (/<(\d+)>/.exec(t) || [])[1];
    return { text: t.replace(/<(\d+)>/g, (x, i) => `(${reasons[i]})`), bare: t.replace(/\s*<\d+>/g, '').trim(), reason: reason === undefined ? '' : reasons[reason].trim() };
  });
};

// One cell "Needs" → named packages, whole phases, conditions, and what is wrong with the text.
function needs(cell, phase) {
  const r = { packages: [], phases: [], conditions: [], finish: [], faults: [] };
  const [start, ...late] = cell.split(/;\s*to finish:/);
  if (late.length > 1) r.faults.push('says "to finish" twice');
  for (const n of split(start)) {
    let m;
    if ((m = /^(\d\d)(?: to (\d\d))?$/.exec(n.bare))) for (let k = +m[1]; k <= +(m[2] || m[1]); k++) r.packages.push(name(phase, k));
    else if (/^WP\d+\.\d\d$/.test(n.bare)) r.packages.push(n.bare);
    else if (n.bare === '–') { if (!n.reason) r.faults.push('names no need and gives no reason'); }
    else if (n.bare === 'all' || (m = /^every package of Phases? (\d+)(?: to (\d+))?$/.exec(n.bare))) {
      if (!n.reason) r.faults.push(`waits for a whole phase without a reason: "${n.text}"`);
      if (m) for (let k = +m[1]; k <= +(m[2] || m[1]); k++) r.phases.push(k); else r.phases.push(phase);
    } else r.conditions.push(n.text);
  }
  for (const n of split(late[0] || '')) r.finish.push(n.text);
  if (!cell.trim()) r.faults.push('names no need and gives no reason');
  for (const c of [...r.conditions, ...r.finish]) {
    if (/\bWP\d|\bPhases? \d|^\d+(?: to \d+)?$/.test(c)) r.faults.push(`has a package or a phase inside a condition: "${c}"`);
  }
  return r;
}

// Rows of all phases in their order: [{ id, phase, step, cell, size, text, requirements }]; step 0 is a missing one.
// → { all: Map id → the row and what follows from it, faults }. "first" is the earliest step in its phase, "wave" the same over all
// phases, "behind" everything it needs, over any number of steps, and "holds" how many packages need it.
function arrange(rows) {
  const all = new Map(), faults = [], places = new Map();
  for (const row of rows) {
    if (all.has(row.id)) { faults.push(`${row.id} stands twice`); continue; }
    const place = places.get(row.phase) ?? 0, p = { ...row, place, ...needs(row.cell, row.phase) };
    places.set(row.phase, place + 1);
    faults.push(...p.faults.map(x => `${row.id} ${x}`));
    all.set(row.id, p);
  }
  for (const p of all.values()) {
    const whole = [...all.values()].filter(q => q !== p && p.phases.includes(q.phase)).map(q => q.id);
    p.needs = [...new Set([...p.packages, ...whole])];
  }
  const open = new Set();
  const visit = p => {
    if (p.wave) return;
    if (open.has(p)) { faults.push(`${p.id} needs itself over other packages (cycle)`); return; }
    open.add(p);
    const before = p.needs.map(n => all.get(n)).filter(Boolean);
    before.forEach(visit);
    open.delete(p);
    p.first = 1 + Math.max(0, ...before.filter(q => q.phase === p.phase).map(q => q.first || 0));
    p.wave = 1 + Math.max(0, ...before.map(q => q.wave || 0));
    p.behind = new Set(before.flatMap(q => [q.id, ...(q.behind || [])]));
  };
  for (const p of all.values()) visit(p);
  for (const p of all.values()) p.holds = [...all.values()].filter(q => q.behind.has(p.id)).length;
  return { all, faults };
}

// Every fault of the order, one sentence each. `decisions`: [{ id, decided, packages }], the decisions of the owner and the packages they name.
function check({ all, faults: early }, decisions) {
  const faults = [...early], last = {}, known = new Map(decisions.map(o => [o.id, o])), letters = [...new Set(decisions.map(o => o.id.replace(/\d+$/, '')))];
  const decision = c => { const id = (/^([A-Z]+)\d+\b/.exec(c) || []); return letters.includes(id[1]) ? id[0] : null; };
  for (const o of decisions) for (const n of o.packages) {
    const p = all.get(n);
    if (!p) faults.push(`${o.id} is needed before ${n}, which does not exist`);
    else if (![...p.conditions, ...p.finish].some(c => c.split(' ')[0] === o.id)) faults.push(`${o.id} is needed before ${n}, but the row of ${n} does not say so`);
  }
  for (const p of all.values()) {
    for (const n of p.needs) {
      const q = all.get(n);
      if (!q) faults.push(`${p.id} needs ${n}, which does not exist`);
      else if (q.phase > p.phase) faults.push(`${p.id} needs ${n} of a later phase`);
      else if (q.phase === p.phase && q.place > p.place) faults.push(`${p.id} stands above ${n}, which it needs`);
    }
    for (const c of [...p.conditions, ...p.finish]) {
      const o = decision(c);
      if (o && !known.has(o)) faults.push(`${p.id} waits for ${o}, which is no decision of the owner`);
      else if (o && !known.get(o).decided && !known.get(o).packages.includes(p.id)) faults.push(`${p.id} waits for ${o}, but the decision does not name ${p.id}`);
    }
    if (!p.step) faults.push(`${p.id} has no step`);
    else if (p.step < p.first) faults.push(`${p.id} has step ${p.step}, too low: its needs allow step ${p.first} at the earliest`);
    else if (p.step > p.first) faults.push(`${p.id} has step ${p.step}, later than needed: step ${p.first} is possible`);
    if (p.step && p.step < (last[p.phase] || 0)) faults.push(`${p.id} has step ${p.step} and stands below step ${last[p.phase]}`);
    last[p.phase] = Math.max(p.step, last[p.phase] || 0);
    // A package that the text of the row uses must be a need. Later ones and the row's own are only mentioned.
    for (const [n] of p.text.matchAll(/\bWP\d+\.\d\d\b/g)) {
      const q = all.get(n);
      if (q && q !== p && q.phase < p.phase && !p.behind.has(n)) faults.push(`${p.id} uses ${n} in its text, but does not name it as a need`);
    }
  }
  return faults;
}

// What can start. `done`: IDs of finished packages, `decided`: decisions that the owner has made.
// → { free, held, next }: free ones, those that wait only for a condition ("waits"), and those that open when these are finished.
function startable(all, done, decided) {
  const left = [...all.values()].filter(p => !done.has(p.id)).sort((a, b) => b.holds - a.holds).map(p => ({ ...p, waits: p.conditions.filter(c => !decided.has(c)) }));
  const ready = left.filter(p => p.needs.every(n => done.has(n))), soon = new Set([...done, ...ready.map(p => p.id)]);
  return { free: ready.filter(p => !p.waits.length), held: ready.filter(p => p.waits.length), next: left.filter(p => !ready.includes(p) && p.needs.every(n => soon.has(n))) };
}

module.exports = { needs, arrange, check, startable };
