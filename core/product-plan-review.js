'use strict';
// Two looks at a product plan before the owner sees it (Spec 03, sections 3.12 and 7.3). The review: a session that did not write the plan compares it
// with the owner's sources (R3-43). The understanding test: two sessions read one phase without the sources and without each other, and a third one
// compares what they would build (R3-49). Sessions only read. Each look leaves one record that belongs to exactly these words of the plan.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { scratch } = require('./copy.js');
const { classOf } = require('./failure.js');
const { createFile } = require('./files.js');
const { choose } = require('./models.js');
const { sha256, unchanged } = require('./records.js');
const { extract } = require('./review-answer.js');
const { reviewer } = require('./review.js');
const schemaCheck = require('./schema-check.js');
const session = require('./session.js');

const KINDS = ['missing', 'not-asked', 'contradiction', 'untestable', 'too-much'], REVIEW = 'review', UNDERSTANDING = 'understanding';
const TRIES = 2, SECONDS = 1800, LEVEL = 'careful';
const text = { type: 'string', pattern: '\\S' }, flag = { type: 'boolean' }, list = (required, properties) => ({ type: 'array', items: { type: 'object', required, properties } });

const FORMS = {
  review: { type: 'object', required: ['read', 'findings', 'notChecked'], properties: { read: { type: 'array', items: text }, notChecked: { type: 'array', items: text }, findings: list(['kind', 'file', 'line', 'source', 'claim', 'why', 'suggestion'], { kind: { enum: KINDS }, file: text, line: { type: 'integer', minimum: 1 }, source: { type: ['string', 'null'] }, claim: text, why: text, suggestion: text }) } },
  understand: { type: 'object', required: ['builds', 'choices', 'questions'], properties: { builds: list(['requirement', 'what'], { requirement: text, what: text }), choices: list(['place', 'choice', 'takes', 'changesOutcome'], { place: text, choice: text, takes: text, changesOutcome: flag }), questions: list(['place', 'question', 'changesOutcome'], { place: text, question: text, changesOutcome: flag }) } },
  compare: { type: 'object', required: ['unclear', 'setAside'], properties: { setAside: list(['point', 'why'], { point: { type: 'integer' }, why: text }), unclear: list(['place', 'what', 'readings', 'points', 'review', 'suggestion'], { place: text, what: text, readings: { type: 'array', items: text }, points: { type: 'array', items: { type: 'integer' } }, review: { type: ['integer', 'null'] }, suggestion: text }) } },
};
const EXAMPLES = {
  review: { read: ['the name of each source that you read to its end'], findings: [{ kind: KINDS.join(' | '), file: 'plan/…', line: 12, source: 'the name of the source, or null', claim: 'what is wrong', why: 'what shows it', suggestion: 'the smallest repair' }], notChecked: ['what you could not judge, and why'] },
  understand: { builds: [{ requirement: 'its ID', what: 'what you would build' }], choices: [{ place: 'ID or heading', choice: 'what the text leaves to you', takes: 'what you would take', changesOutcome: true }], questions: [{ place: 'ID or heading', question: 'what you would ask', changesOutcome: true }] },
  compare: { unclear: [{ place: 'ID or heading', what: 'what is unclear', readings: ['one way to understand it', 'the other way'], points: [1], review: null, suggestion: 'a sentence that would make it clear' }], setAside: [{ point: 2, why: 'why nobody would notice it, or where the text answers it' }] },
};

const instructions = name => fs.readFileSync(path.join(__dirname, '..', 'skills', `plan-${name}.md`), 'utf8').trim();
// The words of a plan without its index: what a look at it belongs to.
const sumOf = plan => sha256(JSON.stringify([...new Set(plan.parts.map(p => p.file))].sort().map(f => [f, plan.texts.get(f).replace(/\r\n/g, '\n')])));
const linesOf = t => t.split(/\r?\n/).length;

// One opinion: { value, by }. `faults(value)` says what cannot be used; then another session tries once more (AR-11).
async function ask(at, { step, name, how, choice, task, cwd, faults, signal, commit, run }) {
  const words = instructions(how), whole = `${words}\n\nYour last message is only this JSON object, filled in:\n\n${JSON.stringify(EXAMPLES[name], null, 1)}\n${task}`;
  let wrong = [], s;
  for (let n = 1; n <= TRIES; n++) {
    s = await run({ step, kind: LEVEL, choice, rights: 'read', cwd, seconds: SECONDS, signal, commit, had: { skills: [{ name: `review/${how}`, sha256: sha256(words) }], packs: [], lessons: [] }, where: { project: at.profile.project },
      task: n === 1 ? whole : `${whole}\n\nAn earlier answer could not be used:\n${wrong.map(w => `- ${w}`).join('\n')}\nBegin again, and avoid these faults.\n` });
    if (s.outcome !== 'finished') throw Object.assign(new WzError(s.exitCode, s.overBudget ? 'BUDGET_USED' : 'NO_PLAN_REVIEW', `A session that looks at the product plan did not finish: ${s.reason}`, `Output: ${s.log}`), classOf(s));
    const value = extract(s.answer);
    wrong = value ? schemaCheck.check(FORMS[name], value).map(f => `${f.path ? `${f.path}: ` : ''}${f.message}`) : ['there is no JSON object in the answer'];
    if (!wrong.length) wrong = faults(value);
    if (!wrong.length) return { value, by: { session: s.session, agent: s.agent, model: s.usedModel ?? s.model ?? null, sameVendor: choice.sameVendor ?? null } };
  }
  throw new WzError(EXIT.notReady, 'NO_VALID_ANSWER', `Nobody gave a valid answer about the product plan in ${TRIES} sessions: ${wrong.join('; ')}`, `Output: ${s.log}`);
}

function lay(folder, files) {
  for (const [f, t] of files) { const to = path.join(folder, ...f.split('/')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, t); }
}

// --- Records ---

const folderOf = project => home('records', 'product-plans', project);
function store(at, plan, { kind, commit, phase = null, ...parts }) {
  const record = { schemaVersion: 1, project: at.profile.project, kind, commit, plan: sumOf(plan), phase, at: new Date().toISOString(), ...parts }, body = JSON.stringify(record);
  schemaCheck.parse('plan-review', body, 'plan-review');
  createFile(path.join(folderOf(at.profile.project), `${record.at.replaceAll(':', '-')}-${kind}-${commit.slice(0, 12)}-${randomBytes(4).toString('hex')}-${sha256(body).slice(0, 16)}.json`), body);
  return record;
}
// A look whose findings were worked in: the same one for the new words, with what changed since. The page shows that nobody looked again.
function carry(at, plan, old, { commit, changed, findings }) {
  const { schemaVersion: _, project: __, at: ___, plan: before, kind, commit: then, since, ...rest } = old;
  return store(at, plan, { ...rest, kind, commit, findings, since: { commit: since?.commit ?? then, plan: since?.plan ?? before, changed: [...new Set([...since?.changed ?? [], ...changed])] } });
}
function all(project) {
  let names;
  try { names = fs.readdirSync(folderOf(project)).filter(f => f.endsWith('.json')).sort(); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  return names.map(n => { const file = path.join(folderOf(project), n); return schemaCheck.parse('plan-review', unchanged(file, fs.readFileSync(file, 'utf8')), file); });
}
// The newest look at exactly these words of the plan, or null.
const newest = (project, plan, kind, phase = null) => all(project).findLast(r => r.kind === kind && r.phase === phase && r.plan === sumOf(plan)) ?? null;

// --- The review (R3-43) ---

// `sources`: [{ name, text }], the text null if nobody could read it. `author`: the agent that wrote the plan.
async function review(at, { commit, plan, sources, author = null, signal, run = session.run }) {
  const readable = sources.filter(s => s.text !== null), files = [...new Set(plan.parts.map(p => p.file))], place = await scratch();
  try {
    lay(place.root, [...files.map(f => [`plan/${f}`, plan.texts.get(f)]), ...readable.map(s => [`sources/${s.name}`, s.text])]);
    const choice = await reviewer({ project: at.profile.project, level: LEVEL, author, cwd: at.root }), names = readable.map(s => s.name), clean = f => f.replaceAll('\\', '/').replace(/^(?:\.\/)?plan\//, '');
    const { value, by } = await ask(at, { step: 'review', name: 'review', how: 'review', choice, cwd: place.root, signal, commit, run,
      task: `\n# What lies here\n\nSources:\n${names.map(n => `- ${n}\n`).join('')}\nPlan:\n${files.map(f => `- plan/${f}\n`).join('')}`,
      faults: v => [
        ...names.filter(n => !v.read.includes(n) && !v.notChecked.some(x => x.includes(n))).map(n => `the source ${n} stands neither under "read" nor under "notChecked"`),
        ...v.findings.flatMap(f => {
          const t = plan.texts.get(clean(f.file)), of = `"${f.claim}"`;
          return [...(files.includes(clean(f.file)) ? f.line > linesOf(t) ? [`${of}: ${f.file} has no line ${f.line}`] : [] : [`${of}: the plan has no file ${f.file}`]), ...(f.source !== null && !names.includes(f.source) ? [`${of}: there is no source ${f.source}`] : []), ...(f.kind === 'missing' && f.source === null ? [`${of}: something that is missing needs its source`] : [])];
        })] });
    const unread = [...sources.filter(s => s.text === null).map(s => s.name), ...names.filter(n => !value.read.includes(n))];
    return store(at, plan, { kind: REVIEW, commit, by: [by], unread, notChecked: value.notChecked, findings: value.findings.map((f, i) => ({ id: i + 1, kind: f.kind, file: clean(f.file), line: f.line, source: f.source, claim: f.claim, why: f.why, suggestion: f.suggestion })) });
  } finally { place.remove(); }
}

// --- The understanding test (R3-49) ---

// What a builder of this phase gets: its two parts and the architecture, also if they stand in one file with others.
function filesOf(plan, phase) {
  const both = plan.phases.get(phase), join = parts => parts.map(p => p.lines.map(l => l.text).join('\n')).join('\n\n');
  if (!both) throw new WzError(EXIT.wrongUse, 'UNKNOWN_PHASE', `The product plan has no phase ${phase}`);
  return [['scope.md', join(both.scope)], ['specification.md', join(both.specification)], ['architecture.md', join(plan.parts.filter(p => p.role === 'architecture'))]].filter(([, t]) => t.trim());
}

async function understand(at, { commit, plan, phase, author = null, signal, run = session.run }) {
  const wanted = plan.requirements.filter(r => r.phase === phase).map(r => r.id), files = filesOf(plan, phase), readings = [];
  // One after the other: neither can see the other, and the limits of the plan are read before each.
  for (let n = 0; n < 2; n++) {
    const place = await scratch();
    try {
      lay(place.root, files);
      readings.push(await ask(at, { step: 'understand', name: 'understand', how: 'understand', choice: choose('understand'), cwd: place.root, signal, commit, run, task: `\n# Phase ${phase}\n\nFiles: ${files.map(([f]) => f).join(', ')}\nRequirements: ${wanted.join(', ')}\n`,
        faults: v => wanted.filter(id => v.builds.filter(b => b.requirement === id).length !== 1).map(id => `builds: the requirement ${id} needs exactly one answer`) }));
    } finally { place.remove(); }
  }
  if (readings[0].by.session === readings[1].by.session) throw new WzError(EXIT.outside, 'SAME_SESSION', 'Both readings came from one session, so they prove nothing');
  const points = readings.flatMap(({ value: v }, i) => [...v.choices.filter(c => c.changesOutcome).map(c => ({ reader: i + 1, place: c.place, what: `${c.choice} (would take: ${c.takes})` })), ...v.questions.filter(q => q.changesOutcome).map(q => ({ reader: i + 1, place: q.place, what: q.question }))]).map((p, i) => ({ id: i + 1, ...p }));
  const found = newest(at.profile.project, plan, REVIEW)?.findings ?? [], builds = wanted.map(id => ({ requirement: id, first: readings[0].value.builds.find(b => b.requirement === id).what, second: readings[1].value.builds.find(b => b.requirement === id).what })), place = await scratch();
  try {
    const choice = await reviewer({ project: at.profile.project, level: LEVEL, author, cwd: at.root });
    const { value, by } = await ask(at, { step: 'review', name: 'compare', how: 'compare', choice, cwd: place.root, signal, commit, run,
      task: `\n# What each would build\n${JSON.stringify(builds, null, 1)}\n\n# Choices and questions that change the outcome\n${JSON.stringify(points, null, 1)}\n\n# Findings of the earlier review\n${JSON.stringify(found.map(({ id, claim }) => ({ id, claim })), null, 1)}\n`,
      faults: v => [...points.filter(p => v.unclear.filter(u => u.points.includes(p.id)).length + v.setAside.filter(s => s.point === p.id).length !== 1).map(p => `the point ${p.id} needs exactly one unclear place, or a reason under "setAside"`),
        ...v.setAside.filter(s => !points.some(p => p.id === s.point)).map(s => `there is no point ${s.point}`),
        ...v.unclear.flatMap(u => [...u.points.filter(n => !points.some(p => p.id === n)).map(n => `there is no point ${n}`), ...(u.review !== null && !found.some(f => f.id === u.review) ? [`the review has no finding ${u.review}`] : [])])] });
    // What was set aside stays in the record, so that nobody has to believe that it did not matter.
    const setAside = value.setAside.map(s => { const p = points.find(x => x.id === s.point); return { place: p.place, what: p.what, why: s.why }; });
    return store(at, plan, { kind: UNDERSTANDING, commit, phase, by: [...readings.map(r => r.by), by], unread: [], notChecked: [], setAside, reviewed: found.length > 0 || newest(at.profile.project, plan, REVIEW) !== null,
      findings: value.unclear.map((u, i) => ({ id: i + 1, kind: 'unclear', place: u.place, claim: u.what, why: u.readings.join(' / ') || u.what, suggestion: u.suggestion, review: u.review })) });
  } finally { place.remove(); }
}

module.exports = { KINDS, REVIEW, UNDERSTANDING, sumOf, newest, all, carry, review, understand, filesOf };
