'use strict';
// The workflow files of this release, workflows/<id>.json (Spec 03, section 3.4): the steps of a piece of work as data. It is no language: five
// kinds of steps, and conditions from a closed list. What a step does stands in the program.
const fs = require('fs'), path = require('path');
const schemaCheck = require('./schema-check.js');

const FOLDER = path.join(__dirname, '..', 'workflows');
// What each kind needs, and what it may have beside "id", "kind" and "when".
const FIELDS = {
  session: { needs: ['session'], may: ['skill', 'task'] }, check: { needs: ['stage'], may: [] }, gate: { needs: ['when'], may: ['then'] },
  decide: { needs: ['question'], may: [] }, each: { needs: ['of', 'run'], may: [] },
};
const RESULT = /^result:([^=]+)=(.+)$/;

const parse = (text, label, id) => schemaCheck.parse('workflow', text, label, w => [
  ...(w.id === id ? [] : [{ path: 'id', message: `must be "${id}", like the name of the file` }]),
  ...w.steps.flatMap((s, i) => {
    const at = `steps[${i}]`, { needs, may } = FIELDS[s.kind], before = w.steps.slice(0, i).map(x => x.id);
    return [
      ...(before.includes(s.id) ? [{ path: `${at}.id`, message: `"${s.id}" is already used` }] : []),
      ...needs.filter(f => !(f in s)).map(f => ({ path: `${at}.${f}`, message: `is missing: a step of the kind "${s.kind}" needs it` })),
      ...Object.keys(s).filter(f => !['id', 'kind', 'when', ...needs, ...may].includes(f)).map(f => ({ path: `${at}.${f}`, message: `does not belong to a step of the kind "${s.kind}"` })),
      ...(s.when ?? []).flatMap((c, j) => { const of = RESULT.exec(c)?.[1]; return of && !before.includes(of) ? [{ path: `${at}.when[${j}]`, message: `no step "${of}" stands before this one` }] : []; }),
      ...(s.run === w.id ? [{ path: `${at}.run`, message: 'a workflow cannot repeat itself' }] : []),
    ];
  }),
]);

const list = () => fs.readdirSync(FOLDER).filter(f => f.endsWith('.json')).map(f => f.slice(0, -'.json'.length)).sort();
const load = id => { const file = path.join(FOLDER, `${id}.json`); return parse(fs.readFileSync(file, 'utf8'), `workflows/${id}.json`, id); };

// Whether a condition holds. `facts`: { facts: name → "yes" | "no" | "unknown", class, results: step → value, outsideMandate }
function holds(condition, { facts = {}, class: level = null, results = {}, outsideMandate = false }) {
  if (condition === 'outside-mandate') return outsideMandate;
  const [, step, value] = RESULT.exec(condition) ?? [];
  if (step) return (results[step] ?? 'not_run') === value;
  const [kind, name] = condition.split(':');
  return kind === 'class' ? level === name : facts[name] === 'yes';
}

// Where a piece of work stands: { step, blocked }, the first step that has not passed, or null at the end. A step whose condition does not hold is
// left out; a gate waits there instead, and `blocked` names the conditions that are missing. A failed step stays the present one: section 4.1 of
// Spec 02 answers it, and no workflow has rules of its own for that.
function position({ steps }, given) {
  for (const step of steps) {
    if (given.results?.[step.id] === 'passed') continue;
    const missing = (step.when ?? []).filter(c => !holds(c, given));
    if (missing.length && step.kind !== 'gate') continue;
    if (!missing.length && step.kind === 'gate' && !step.then) continue;
    return { step, blocked: missing };
  }
  return null;
}

module.exports = { parse, list, load, holds, position };
