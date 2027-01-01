'use strict';
// What the comparison shows (R2-42; Spec 02, section 7.3).  node report.js <record>
// This rule stands here since before the first session. The list stays in the context packet if no answer is worse, which means that none that the side
// without it holds in most rounds is missed by the side with it in most rounds, and at least one of these is true:
//   missed   over all sessions at least 3 fewer places are missed, and at least a fifth fewer
//   usage    not more places are missed, and the middle sessions of all packages together use at least a tenth less
// Places are the answers that right.js has for each place a change reaches. Usage is weighed as the agent's maker weighs it: new input 1, input from
// the cache 0.1, output 5. Time does not count.
const fs = require('fs'), path = require('path');
const { named } = require('./right.js');

const LESS = { atLeast: 3, missed: 0.2, usage: 0.1 }, PACKAGES = 6;
const middle = list => list.toSorted((a, b) => a - b)[(list.length - 1) >> 1];
const weighed = u => u.input + 0.1 * u.cached + 5 * u.output;

// { sides: { without, own }, worse, better, missing, fewer, usage, gain }. gain is null as long as sessions are missing. `places(package)`: the names of its places.
function compare(trial, places = named) {
  const cases = [...new Set(trial.runs.map(r => r.case))], sides = {}, missing = Math.max(trial.rounds, 3) * PACKAGES * 2 - trial.runs.length;
  for (const name of ['without', 'own']) {
    const mine = trial.runs.filter(r => r.text === name), held = new Set(), of = id => mine.filter(r => r.case === id);
    for (const id of cases) for (const k of Object.keys(of(id)[0]?.met ?? {})) if (of(id).filter(r => r.met[k]).length * 2 > of(id).length) held.add(k);
    const sum = f => Math.round(cases.reduce((n, id) => n + (middle(of(id).map(f).filter(x => x !== null)) ?? 0), 0));
    sides[name] = { held, sessions: mine.length, usageUnknown: mine.filter(r => !r.usage).length, all: mine.flatMap(r => Object.entries(r.met).filter(([, ok]) => !ok).map(([k]) => `${k} (${r.round})`)),
      missed: mine.reduce((n, r) => n + places(r.case).filter(p => r.met[`${r.case}-${p}`] === false).length, 0), usage: sum(r => r.usage && weighed(r.usage)), seconds: sum(r => r.seconds) };
  }
  const { without, own } = sides, worse = [...without.held].filter(k => !own.held.has(k)), better = [...own.held].filter(k => !without.held.has(k)), fewer = without.missed - own.missed >= Math.max(LESS.atLeast, without.missed * LESS.missed), usage = own.missed <= without.missed && own.usage <= without.usage * (1 - LESS.usage);
  return { sides, worse, better, missing, fewer, usage, gain: missing > 0 || without.usageUnknown || own.usageUnknown ? null : !worse.length && (fewer || usage) };
}
function main([record]) {
  const c = compare(JSON.parse(fs.readFileSync(record, 'utf8')));
  for (const [name, s] of Object.entries(c.sides)) console.log(`${name === 'own' ? 'with the list' : 'without'}: ${s.sessions} sessions, ${s.missed} places missed, usage ${s.usage}, ${s.seconds} s; all answers missed: ${s.all.join(', ') || 'none'}`);
  console.log(`worse: ${c.worse.join(', ') || 'nothing'}; better: ${c.better.join(', ') || 'nothing'}; fewer places missed: ${c.fewer}; less usage: ${c.usage}`);
  console.log(c.gain === null ? `no result yet, ${c.missing} sessions are missing` : c.gain ? 'a gain: the list stays in the context packet' : 'no gain');
}
module.exports = { compare };
if (require.main === module) main(process.argv.slice(2));
