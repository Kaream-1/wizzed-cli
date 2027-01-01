'use strict';
// Whether a project learns (R12-07), from its outcomes and its lessons: how many failures came back although a lesson was active, beside first attempts,
// repairs, returns by reason and usage. Each number has its cases, and under LEAST of them it is no number yet. Only reads.
const { WzError } = require('./envelope.js');
const lessons = require('./lessons.js');
const outcome = require('./outcome.js');

const LEAST = 20;
const middle = list => { const s = list.toSorted((a, b) => a - b), half = Math.floor(s.length / 2); return s.length % 2 ? s[half] : Math.round((s[half - 1] + s[half]) / 2); };
const figure = (cases, work) => ({ cases, value: cases < LEAST ? null : work() });

// `lines`: every line of the lessons, the oldest first. { returned: [{ package, lesson, what, commit }], figures }
function work(outcomes, lines) {
  const since = new Map(), until = new Map();
  for (const l of lines) if (l.status === 'active') { if (!since.has(l.id)) since.set(l.id, l); until.delete(l.id); } else if (since.has(l.id)) until.set(l.id, l.at);
  const during = (f, l) => f.at && Date.parse(f.at) > Date.parse(l.at) && !(until.has(l.id) && Date.parse(f.at) > Date.parse(until.get(l.id)));
  const ofLesson = (f, l) => l.formRef === `check:${f.what}` || (f.fingerprint === l.appliesTo.fingerprint && (l.appliesTo.check ?? 'review') === f.what);
  const returned = outcomes.flatMap(o => lessons.failuresOf(o).flatMap(f => { const l = [...since.values()].find(x => during(f, x) && ofLesson(f, x)); return l ? [{ package: o.package, lesson: l.id, what: f.what, commit: f.commit }] : []; }));
  const first = [...since.values()].map(l => Date.parse(l.at)).sort((a, b) => a - b)[0], after = outcomes.filter(o => first !== undefined && Date.parse(o.decisions.at(-1).at) > first);
  const counted = outcomes.filter(o => Number.isInteger(o.attempts)), accepted = outcomes.filter(o => o.decision === 'accept'), used = accepted.filter(o => o.tokens !== outcome.UNKNOWN), back = outcomes.flatMap(o => o.decisions.filter(d => d.decision !== 'accept'));
  return { returned, figures: {
    returned: figure(after.length, () => returned.length),
    firstAttempt: figure(counted.length, () => counted.filter(o => o.attempts === 1 && o.decisions.every(d => d.decision === 'accept')).length),
    repairs: figure(counted.length, () => counted.reduce((n, o) => n + o.repairs, 0)),
    returns: figure(outcomes.length, () => Object.fromEntries([...Map.groupBy(back, d => d.reason)].map(([reason, list]) => [reason, list.length]).sort())),
    tokens: figure(used.length, () => middle(used.map(o => o.tokens.input + o.tokens.output + o.tokens.cacheWrite))),
  } };
}

const SAYS = {
  returned: (v, n) => `${v} in ${n} packages since the first active lesson`, firstAttempt: (v, n) => `${v} of ${n} packages`, repairs: (v, n) => `${v} in ${n} packages`,
  returns: (v, n) => `${Object.entries(v).map(([reason, count]) => `${reason} ${count}`).join(', ') || 'none'}, in ${n} packages`, tokens: (v, n) => `${v}, the middle of ${n}`,
};
const NAMES = { returned: 'Failures that returned although a lesson was active', firstAttempt: 'Accepted at the first attempt', repairs: 'Repairs', returns: 'Returns by reason', tokens: 'New tokens per accepted package' };
const textOf = figures => ['Learning in this project:', ...Object.entries(figures).map(([key, { cases, value }]) => `    ${NAMES[key]}: ${value === null ? `too few cases (${cases}, it takes ${LEAST})` : SAYS[key](value, cases)}`)];

// For `wz doctor`. Nothing here is a fault of the installation, so it only warns. { data, warnings, errors, lines }
function look(project) {
  if (!project) return { data: null, warnings: [], errors: [], lines: [] };
  try {
    const outcomes = [...outcome.read(project).values()], { returned, figures } = work(outcomes, lessons.lines(project));
    return { data: outcomes.length ? { ...figures, returnedFailures: returned } : null, errors: [], lines: outcomes.length ? textOf(figures) : [],
      warnings: returned.map(r => ({ code: 'FAILURE_RETURNED', message: `${r.what} failed in ${r.package} at ${r.commit.slice(0, 12)}, although the lesson ${r.lesson} was active`, hint: 'wz review --lessons shows it. Its form may be too weak' })) };
  } catch (e) { if (!(e instanceof WzError)) throw e; return { data: null, errors: [], lines: [], warnings: [{ code: e.code, message: e.message, hint: e.errors[0].hint }] }; }
}

module.exports = { LEAST, work, textOf, look };
