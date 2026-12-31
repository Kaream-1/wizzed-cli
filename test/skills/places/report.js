'use strict';
// What the comparison shows (R4-66; Spec 02, section 7.3).  node report.js <record> <folder of --keep>
// This rule stands here since before the first session. It stays if
//   1. no answer is worse: none that the side without holds in most rounds is missed by the side with it in most rounds, and
//   2. at least one of these is true:
//      repairs   over all sessions the project's type check fails at least a fifth less often, and at least 3 times less
//      usage     the middle sessions of all packages together use at least a tenth less
// Usage is weighed as the agent's maker weighs it: new input 1, input from the cache 0.1, output 5.
// Whoever has fewer places missed, but neither of the two, sees it in the list; the owner decides then.
const fs = require('fs'), path = require('path');

const LESS = { repairs: 0.2, atLeast: 3, usage: 0.1 };
const middle = list => list.toSorted((a, b) => a - b)[(list.length - 1) >> 1];
const weighed = u => u.input + 0.1 * u.cached + 5 * u.output;
const lines = file => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
// What a session ran, from the lines that ready.js lets the two programs write.
const ranIn = (keep, r) => { const at = path.join(keep, `${r.case}-${r.text}-${r.round}`, 'work', '.git'); return { exists: fs.existsSync(at), types: lines(path.join(at, 'types.jsonl')), wz: lines(path.join(at, 'wz.jsonl')) }; };

// { sides: { without, own }, worse, better, missing, gain }. `ran(run)` gives { types, wz } of a session.
function compare(trial, ran) {
  const cases = [...new Set(trial.runs.map(r => r.case))], sides = {};
  const missing = trial.rounds * 6 * 2 - trial.runs.length;
  for (const name of ['without', 'own']) {
    const mine = trial.runs.filter(r => r.text === name), held = new Set();
    for (const id of cases) {
      const rounds = mine.filter(r => r.case === id);
      for (const k of Object.keys(rounds[0]?.met ?? {})) if (rounds.filter(r => r.met[k]).length * 2 > rounds.length) held.add(k);
    }
    const all = mine.map(r => ({ ...r, ran: ran(r) })), count = f => all.reduce((n, r) => n + f(r), 0);
    sides[name] = {
      held, sessions: mine.length, usageUnknown: count(r => r.usage ? 0 : 1),
      missed: mine.flatMap(r => Object.entries(r.met).filter(([, ok]) => !ok).map(([k]) => `${k} (${r.round})`)),
      repairs: count(r => r.ran.types.filter(x => x.code !== 0).length), typeChecks: count(r => r.ran.types.length),
      where: count(r => r.ran.wz.filter(x => x.words.includes('--where')).length), errors: count(r => r.ran.wz.filter(x => x.words.includes('--errors')).length), notUsed: count(r => r.ran.wz.length ? 0 : 1),
      usage: Math.round(cases.reduce((n, id) => n + (middle(mine.filter(r => r.case === id && r.usage).map(r => weighed(r.usage))) ?? 0), 0)),
      seconds: Math.round(cases.reduce((n, id) => n + (middle(mine.filter(r => r.case === id).map(r => r.seconds)) ?? 0), 0)),
    };
  }
  const { without, own } = sides, worse = [...without.held].filter(k => !own.held.has(k)), better = [...own.held].filter(k => !without.held.has(k));
  const repairs = without.repairs - own.repairs >= Math.max(LESS.atLeast, without.repairs * LESS.repairs), usage = own.usage <= without.usage * (1 - LESS.usage);
  return { sides, worse, better, missing, repairs, usage, gain: missing > 0 || without.usageUnknown || own.usageUnknown ? null : !worse.length && (repairs || usage) };
}

function main([record, keep]) {
  const trial = JSON.parse(fs.readFileSync(record, 'utf8')), gone = trial.runs.filter(r => !ranIn(keep, r).exists);
  if (gone.length) throw new Error(`${gone.length} sessions are not in ${keep}, so nobody knows what they ran`);
  const c = compare(trial, r => ranIn(keep, r));
  for (const [name, s] of Object.entries(c.sides)) console.log(`${name === 'own' ? 'with R4-66' : 'without'}: ${s.sessions} sessions, type check failed ${s.repairs} of ${s.typeChecks} times, usage ${s.usage}, ${s.seconds} s; --where ${s.where}, --errors ${s.errors}, neither in ${s.notUsed} sessions; missed: ${s.missed.join(', ') || 'nothing'}`);
  console.log(`worse: ${c.worse.join(', ') || 'nothing'}; better: ${c.better.join(', ') || 'nothing'}; fewer repairs: ${c.repairs}; less usage: ${c.usage}`);
  console.log(c.gain === null ? 'no result yet' : c.gain ? 'a gain: R4-66 stays' : 'no gain');
}
module.exports = { compare };
if (require.main === module) try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
