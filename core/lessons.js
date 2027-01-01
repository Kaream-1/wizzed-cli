'use strict';
// Lessons (Spec 02, section 3.11; R12-04, R12-05). Code decides by triggers over the outcomes whether one is looked for, and keeps at most one candidate
// per package. A candidate says the cause with its evidence, and when it does not apply. Only a form that was proven and that the owner accepted
// makes it active (core/lesson-proof.js), and no session receives the text of a lesson. The last line with an ID counts.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { withLock } = require('./files.js');
const { diagnose } = require('./diagnose.js');
const { oneLine } = require('./packet.js');
const schemaCheck = require('./schema-check.js');

const LATE = 2, BEFORE = 5; // So many repairs are late, and so many earlier packages of a class say what is usual.
const PRINT = /^[0-9a-f]{16}$/;
const fileOf = project => home('records', 'lessons', `${project}.jsonl`);

// Every line, the oldest first.
function lines(project) {
  const file = fileOf(project);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  return text.split('\n').flatMap((line, i) => {
    if (!line) return [];
    try { return [schemaCheck.parse('lesson', line, `${file}, line ${i + 1}`)]; } catch (e) {
      if (!(e instanceof WzError) || e.code === 'UNKNOWN_VERSION') throw e;
      throw new WzError(EXIT.wrongUse, 'DAMAGED_RECORD', e.message, 'Correct that line, or move the file away');
    }
  });
}
// The present state of each lesson: id → lesson
const read = project => new Map(lines(project).map(l => [l.id, l]));

// Adds what `make(present)` returns: whole lessons, or new ones without an ID.
async function add(project, make) {
  return withLock(`_lessons_${project}`, () => {
    const there = read(project);
    let next = Math.max(0, ...[...there.keys()].map(id => +id.slice(2)));
    const fresh = make(there).map(l => ({ schemaVersion: 1, ...l, id: l.id ?? `l-${String(++next).padStart(3, '0')}`, at: new Date().toISOString(), project })), text = fresh.map(l => `${JSON.stringify(l)}\n`);
    text.forEach(l => schemaCheck.parse('lesson', l, 'lesson'));
    if (!fresh.length) return [];
    fs.mkdirSync(path.dirname(fileOf(project)), { recursive: true });
    const to = fs.openSync(fileOf(project), 'a');
    try { fs.writeFileSync(to, text.join('')); fs.fsyncSync(to); } finally { fs.closeSync(to); }
    return fresh;
  });
}

const failuresOf = o => Array.isArray(o.failures) ? o.failures.filter(f => f.class === 'F3' && PRINT.test(f.fingerprint)) : [];
const printOf = f => `${f.what}:${f.fingerprint}`;
const median = list => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];

// Why a lesson is looked for in this package, or null if it went as planned: { trigger, failure, states }. `earlier`: the outcomes decided before it.
function triggerOf(o, earlier) {
  const found = (trigger, faulty, repaired, failure = null) => ({ trigger, failure, states: { faulty: faulty ?? null, repaired: repaired ?? null } }), by = (trigger, f) => found(trigger, f.commit, f.repaired, f);
  const back = o.decisions.find(d => d.decision !== 'accept'), [changed] = o.observed, failures = failuresOf(o);
  if (back) return found('returned', back.commit, o.decisions.findLast(d => d.decision === 'accept' && Date.parse(d.at) > Date.parse(back.at))?.commit);
  if (changed) return found('escaped', changed.from ?? o.commit, changed.commit);
  const known = new Set(earlier.flatMap(failuresOf).map(printOf)), again = failures.findLast((f, i) => known.has(printOf(f)) || failures.slice(0, i).some(x => printOf(x) === printOf(f) && x.commit !== f.commit));
  if (again) return by('same-failure', again);
  const proven = failures.findLast(f => f.cause);
  if (o.decision === 'accept' && failures.length && (proven || o.repairs >= LATE)) return by('solved-late', proven ?? failures.at(-1));
  const usual = earlier.filter(e => e.class === o.class && e.decision === 'accept' && Number.isInteger(e.attempts)).map(e => e.attempts);
  if (o.attempts === 1 && Array.isArray(o.failures) && !o.failures.length && usual.length >= BEFORE && median(usual) >= 2) return found('went-better', null, null);
  return null;
}

// `cause`: what a diagnose session proved, with its `lesson`.
const candidate = (o, { trigger, failure, states }, cause) => ({
  status: 'candidate', package: o.package, trigger, lesson: oneLine(cause.lesson.text, 600), cause: oneLine(`${cause.path}${cause.line ? `:${cause.line}` : ''}: ${cause.text}`, 600),
  evidence: [oneLine(`${cause.command}: ${cause.evidence}`, 600)], notWhen: oneLine(cause.lesson.notWhen, 600),
  appliesTo: { steps: ['build'], technology: [], traits: [], paths: [cause.path], check: failure && failure.what !== 'review' ? failure.what : null, fingerprint: failure?.fingerprint ?? null },
  reach: 'project', form: cause.lesson.form, formRef: null, outsideText: false, feedback: ['returned', 'escaped'].includes(trigger) ? o.feedback : 'none', replaces: null, until: null, states,
});

// Packages with a trigger and without a lesson: [{ outcome, found }]
function open(outcomes, lessons) {
  const there = new Set([...lessons.values()].map(l => l.package)), all = outcomes.toSorted((a, b) => Date.parse(a.decisions.at(-1).at) - Date.parse(b.decisions.at(-1).at));
  return all.flatMap((o, i) => { const found = there.has(o.package) ? null : triggerOf(o, all.slice(0, i)); return found ? [{ outcome: o, found }] : []; });
}

// Writes the candidates whose cause a diagnose session of the run proved already. Starts nothing. { added, due }: due ones need a session.
async function settle(project, outcomes) {
  const ready = x => x.found.failure?.cause?.lesson;
  const added = await add(project, there => open(outcomes, there).filter(ready).map(x => candidate(x.outcome, x.found, x.found.failure.cause)));
  return { added, due: open(outcomes, read(project)) };
}

const WHY = {
  'same-failure': 'The same failure happened more than once.', 'solved-late': 'It took several repairs until the package was right.', escaped: 'Somebody had to change the work after it was accepted, so the checks let something through.',
  returned: 'The owner did not accept the work at first.', 'went-better': 'It was right at the first attempt, which packages of this class seldom are. Look for what made the difference: "cause" is then what helped, and the command shows that it is there.',
};
function packetOf(o, { trigger, failure, states }) {
  const say = text => `- ${oneLine(text, 900)}`;
  return ['\n## What happened [verified]', say(WHY[trigger]), ...o.decisions.filter(d => d.decision !== 'accept').map(d => say(`The owner's answer at ${d.commit.slice(0, 12)}: ${d.decision}, ${d.reason}${d.words ? `: ${d.words}` : ''}`)),
    ...(failure ? [say(`What failed: ${failure.what}, at ${failure.commit}`)] : []), ...o.observed.slice(0, 5).map(c => say(`Changed after the yes: ${c.files.map(f => f.path).join(', ')}, in ${c.commit}`)),
    ...(states.faulty ? [say(`You stand at ${states.faulty}, where it was still wrong${states.repaired ? `. What put it right: git diff ${states.faulty} ${states.repaired}` : '. It was never put right'}`)] : [say(`You stand at ${o.commit}, the accepted work`)]), ''].join('\n');
}

// One short diagnose session for each package that is due, after the owner's decision. What cannot be proven leaves nothing. { added, warnings }
async function look(at, due, { signal, run } = {}) {
  const added = [], warnings = [];
  for (const { outcome: o, found } of due) {
    if (signal?.aborted) break;
    try {
      const { cause: text, ...d } = await diagnose(at, { name: o.package, commit: found.states.faulty ?? o.commit, level: o.class === 'unavailable' ? 'careful' : o.class, packet: packetOf(o, found), lesson: true, signal, ...(run && { run }) });
      added.push(...await add(at.profile.project, there => [...there.values()].some(l => l.package === o.package) ? [] : [candidate(o, found, { ...d, text })]));
    } catch (e) {
      if (!(e instanceof WzError) || e.severe) throw e;
      warnings.push({ code: 'LESSON_OPEN', message: `No lesson was found for ${o.package}: ${e.message}`, hint: e.errors[0].hint });
      if (e.code !== 'DIAGNOSIS_UNPROVEN' && e.code !== 'GIT') break; // The next session would meet the same.
    }
  }
  return { added, warnings };
}

const textOf = (lessons, due) => [
  ...[...lessons].map(l => `${l.id}  ${l.status}, ${l.formRef ?? `proposed form: ${l.form}`}, from ${l.package} (${l.trigger})\n       ${l.lesson}\n       Cause: ${l.cause}\n       Not when: ${l.notWhen}`),
  ...due.map(x => `${x.outcome.package} has no lesson yet (${x.found.trigger})`),
].join('\n') || 'There is no lesson, and nothing gives a reason to look for one';

module.exports = { lines, read, add, triggerOf, settle, look, textOf, failuresOf, printOf };
