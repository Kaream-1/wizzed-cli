'use strict';
// What the runs of a trial mean. A record holds only the runs, so that nobody can write a result that they do not show.

const STARTS = 'starts';

// A record may hold only some cases of its skill, those that `cases` names. Then it is judged on them alone.
const casesOf = (trial, cases) => trial.cases ? cases.filter(c => trial.cases.includes(c.id)) : cases;

// { texts: { name: { met, of, failed, usage, lines } }, against: { candidate: comparison }, betterThanSkill, keep, risks, missing }
function judge(trial, all) {
  const cases = casesOf(trial, all);
  const runs = new Map(), key = (...x) => x.join('\0');
  for (const r of trial.runs) runs.set(key(r.text, r.case, r.round), r);
  const rounds = Array.from({ length: trial.rounds }, (_, i) => i + 1), missing = [];
  for (const t of trial.texts) for (const c of cases) for (const n of rounds) if (!runs.has(key(t.name, c.id, n))) missing.push(`${t.name}, ${c.id}, round ${n}`);

  const kind = Object.fromEntries(trial.texts.map(t => [t.name, t.kind]));
  const criteria = cases.flatMap(c => [{ case: c, id: STARTS }, ...c.checks.map(k => ({ case: c, id: k.id, risk: k.risk }))]);
  // In how many rounds a text met a criterion. It holds the criterion if that is more than half of them: the middle of the runs.
  const times = (name, k) => rounds.filter(n => { const r = runs.get(key(name, k.case.id, n)); return r && (k.id === STARTS ? r.started === k.case.starts : r.met[k.id] === true); }).length;
  const holds = (name, k) => times(name, k) * 2 > trial.rounds, label = k => `${k.case.id}/${k.id}`;

  // `a` seen from `b`. Without a skill nothing can start, so that is no difference between the two.
  const compare = (a, b) => {
    const those = criteria.filter(k => k.id !== STARTS || (kind[a] !== 'without' && kind[b] !== 'without'));
    const gained = those.filter(k => holds(a, k) && !holds(b, k)).map(label), lost = those.filter(k => !holds(a, k) && holds(b, k)).map(label);
    return { result: gained.length > lost.length ? 'better' : gained.length < lost.length ? 'worse' : 'equal', gained, lost };
  };

  // The middle of the lines of code in each case that counts them.
  const linesOf = mine => Object.fromEntries(cases.filter(c => c.code).map(c => [c.id, mine.filter(r => r.case === c.id && r.lines !== undefined).map(r => r.lines).sort((a, b) => a - b)]).filter(([, l]) => l.length).map(([id, l]) => [id, l[(l.length - 1) >> 1]]));

  const texts = {};
  for (const { name } of trial.texts) {
    const mine = trial.runs.filter(r => r.text === name), counted = criteria.filter(k => k.id !== STARTS || kind[name] !== 'without'), known = mine.filter(r => r.usage);
    const sum = f => known.reduce((n, r) => n + r.usage[f], 0);
    texts[name] = {
      met: counted.reduce((n, k) => n + times(name, k), 0), of: counted.length * trial.rounds, failed: counted.filter(k => !holds(name, k)).map(label),
      usage: { runs: mine.length, unknown: mine.length - known.length, input: sum('input'), cached: sum('cached'), output: sum('output') }, seconds: Math.round(mine.reduce((n, r) => n + r.seconds, 0)), lines: linesOf(mine), refused: mine.reduce((n, r) => n + (r.refused ?? 0), 0),
    };
  }
  const named = k => trial.texts.find(t => t.kind === k)?.name, skill = named('skill'), without = named('without'), ours = named('own') ?? skill;
  // A risk counts as prevented only if it never happened with the skill.
  const risks = skill ? criteria.filter(k => k.risk && times(skill, k) === trial.rounds).map(k => k.risk) : [];
  const effect = skill && without ? compare(skill, without) : null;
  return {
    texts, missing, effect, risks, keep: effect ? effect.result === 'better' || (effect.result === 'equal' && risks.length > 0) : null,
    against: ours ? Object.fromEntries(trial.texts.filter(t => t.kind === 'candidate').map(t => [t.name, compare(t.name, ours)])) : {},
    betterThanSkill: skill ? trial.texts.filter(t => ['own', 'candidate'].includes(t.kind) && compare(t.name, skill).result === 'better').map(t => t.name) : [],
  };
}
module.exports = { casesOf, judge };
