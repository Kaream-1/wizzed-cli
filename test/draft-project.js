'use strict';
// A stand-in for the sessions that write and look at a product plan (WP3.12): no program starts, so a whole draft takes seconds. It writes the
// sample plan of plan-project.js in the small form, step by step, and keeps what each session was asked and could see.
const fs = require('fs'), path = require('path');
const { stateProject } = require('./state-project.js');
const { texts, model, SCOPE, SPEC } = require('./plan-project.js');
const { tempFolder } = require('./helpers.js');

const SCOPE_FILE = 'docs/plan/scope.md', SPEC_FILE = 'docs/plan/specification.md';
const deeper = s => s.replace(/^# (.*)$/m, '').replace(/^## (?:\d+\. )?/gm, '### ').replace(' (section 2)', '').trim(), top = s => s.replace(/^# .*$/m, '').trim();
const OUTLINE = { phases: [{ name: 'Keeping', items: ['Keeping notes', 'Finding notes'] }, { name: 'Sharing', items: ['Sharing notes'] }] };
const JOURNEYS = { schemaVersion: 1, users: [{ id: 'writer', who: 'Who writes notes', wants: 'To lose none' }], journeys: [{ id: 'j-1', title: 'Keep a note', user: 'writer', start: 'An empty list', goal: 'The note is there tomorrow', steps: ['Write it', 'Close the program', 'Open it again'], parts: [], covers: [] }] };
const step = task => /^Write the plan of a whole product: (.+)$/m.exec(task)?.[1] ?? (task.startsWith('# Review the plan') ? 'review' : task.startsWith('# Say what you would build') ? 'understand' : task.startsWith('# Compare two readings') ? 'compare' : '?');
const everyFile = folder => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(folder, path.join(e.parentPath, e.name)).replaceAll('\\', '/')).filter(f => !f.startsWith('.git/')).sort();

// `say`: step → ({ asked, n, usual, write, read }) → the answer; n counts the sessions of this step. `usual()` does what the step usually does.
function sessions(say = {}) {
  const seen = [], t = texts(model());
  const usual = (name, { asked, write, read }) => {
    const points = [...asked.task.matchAll(/^(\d+)\. /gm)].map(m => +m[1]);
    if (name === 'sources') return { size: 'product', why: 'It has several parts', sources: everyFile(asked.folders[0]).map(f => ({ name: f, gave: 'Wishes', lastLine: fs.readFileSync(path.join(asked.folders[0], f), 'utf8').trimEnd().split('\n').at(-1) })), statements: [{ text: 'No note is lost', label: 'stated', source: everyFile(asked.folders[0])[0] }], contradictions: [] };
    if (name === 'outline') { write(SCOPE_FILE, `# Notes: scope\n\n${top(t[`${SCOPE}/index.md`])}\n`); return OUTLINE; }
    if (name === 'questions') return { questions: [{ question: 'Who may take a share back?', why: 'It changes the rights', recommendation: 'Only its owner' }], assumptions: [{ text: 'One file is fast enough', why: 'Nobody has many notes' }] };
    if (name === 'architecture') { write(SPEC_FILE, `# Notes: architecture\n\n${top(t[`${SPEC}/architecture.md`])}\n`); return { done: true, open: [] }; }
    if (/^phase/.test(name)) { const n = name.at(-1); for (const [f, from] of [[SCOPE_FILE, SCOPE], [SPEC_FILE, SPEC]]) write(f, `${read(f)}\n## Phase ${n}: ${OUTLINE.phases[n - 1].name}\n\n${deeper(t[`${from}/phase-0${n}-sample.md`])}\n`); if (n === '1') write('journeys.json', JSON.stringify(JOURNEYS)); return { done: true, open: [] }; }
    if (/^repair/.test(name)) { const list = asked.task.split('# What has to be looked at')[1].split('\nThe sources of the owner')[0]; return { answers: [...list.matchAll(/^(\d+)\. /gm)].map(m => ({ id: +m[1], done: 'repaired', why: 'Done' })) }; }
    if (name === 'review') return { read: everyFile(path.join(asked.cwd, 'sources')), findings: [], notChecked: [] };
    if (name === 'understand') return { builds: [...new Set(/^Requirements: (.*)$/m.exec(asked.task)[1].split(', '))].map(r => ({ requirement: r, what: 'What it says' })), choices: [], questions: [] };
    if (name === 'compare') return { unclear: [], setAside: [] };
    throw new Error(`no answer for ${name} ${points}`);
  };
  const run = async asked => {
    const name = step(asked.task), n = seen.filter(s => s.name === name).length + 1;
    seen.push({ name, asked, files: everyFile(asked.cwd), sources: (asked.folders ?? []).flatMap(everyFile) });
    const tools = { asked, n, write: (f, x) => { const to = path.join(asked.cwd, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, x); }, read: f => fs.readFileSync(path.join(asked.cwd, f), 'utf8') };
    const own = Object.keys(say).find(k => name === k || name.startsWith(`${k} `)), answer = own ? await say[own]({ ...tools, usual: () => usual(name, tools) }) : usual(name, tools);
    return { outcome: 'finished', exitCode: 0, reason: null, session: `s-${seen.length}`, agent: 'any', model: 'm', log: 'log', ...(answer?.outcome ? answer : { answer: JSON.stringify(answer) }) };
  };
  return { run, seen, names: () => seen.map(s => s.name) };
}

// A project without a plan, and the files that the owner names.
async function draftProject(t, sources = { 'talk.md': 'Owner: no note may be lost.\nOwner: others shall read them.\n' }) {
  const p = await stateProject(t), folder = tempFolder(t);
  p.git('config', 'user.name', 'test'); p.git('config', 'user.email', 'test@example.invalid');
  for (const [f, x] of Object.entries(sources)) { fs.mkdirSync(path.dirname(path.join(folder, f)), { recursive: true }); fs.writeFileSync(path.join(folder, f), x); }
  const { present } = require('../core/check.js'), { draft } = require('../core/product-plan-draft.js');
  const answers = path.join(folder, '..', `${path.basename(folder)}-answers.md`); fs.writeFileSync(answers, 'Only its owner may take it back.\n'); t.after(() => fs.rmSync(answers, { force: true }));
  return { ...p, folder, answers, named: Object.keys(sources).map(f => path.join(folder, f)), draft: async (s, words = [], more = {}) => draft(await present(p.cwd), words, { run: s.run, ...more }), at: () => present(p.cwd), show: f => p.git('show', `wz/plan-draft:${f}`) };
}

module.exports = { sessions, draftProject, JOURNEYS, SCOPE_FILE, SPEC_FILE };
