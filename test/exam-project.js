'use strict';
// A product and an exam about it, for the tests of WP8.16. Files, Git, searches and records are real; what the sessions of the exam say comes from the test.
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { makeProject } = require('./sample-project.js');
const { tempFolder, git } = require('./helpers.js');
const exam = require('../core/exam.js');
const tests = require('../core/exam-tests.js');
const { home } = require('../core/config.js');

const NAME = 'example-tool', BRIEF = 'I want a page for my small shop.\nIt shows the opening hours. A greeting would be nice.\n';
const words = task => /^The words: (.*)$/m.exec(task)[1].split(', ');
// Three tests: one command that must pass, one of a person that must, one that is welcome.
const written = ([a, b, c], check = "process.exit(require('fs').existsSync('hours.txt') ? 0 : 1)") => ({
  tests: [
    { id: `hours-${a}`, statement: 'The hours are there', from: 'It shows the opening hours.', must: true, run: ['node', '{hidden}/hours.js'], steps: null },
    { id: `seen-${b}`, statement: 'A visitor sees the hours', from: 'shows the opening\nhours', must: true, run: null, steps: 'Open the page and look for the hours' },
    { id: `greeting-${c}`, statement: 'It greets', from: 'A greeting would be nice.', must: false, run: null, steps: 'Open the page and look for a greeting' },
  ],
  files: [{ name: 'hours.js', text: `// ${a}\n${check}\n` }],
});

function examProject(t, { plan = {}, brief = BRIEF, settings } = {}) {
  const agent = fakeAgent(t), cwd = makeProject(agent.cwd), outside = tempFolder(t), asked = [];
  git(cwd, 'checkout', '-q', 'main');
  if (settings) { fs.mkdirSync(home(), { recursive: true }); fs.writeFileSync(home('config.json'), JSON.stringify({ schemaVersion: 1, device: 'here', projects: [], ...settings })); }
  fs.writeFileSync(path.join(outside, 'brief.md'), brief);
  const file = path.join(outside, 'exam.json'), planned = more => fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, project: NAME, step: 'D1', brief: 'brief.md', author: 'A. Client', trouble: ['the network is gone for an hour'], ...plan, ...more }));
  planned();
  const says = { tests: written, walk: () => 'yes', judge: () => ({ accepts: true, reasons: 'All of it is there', missing: [] }) };
  const run = async o => {
    const name = o.had.skills[0].name, folder = home('state', 'sessions', o.id);
    asked.push({ ...o, name, files: fs.readdirSync(o.cwd, { recursive: true }).map(f => f.replaceAll('\\', '/')) });
    fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'task.txt'), o.task); // As a real one does it.
    const answer = name === 'exam-tests' ? says.tests(words(o.task), undefined, asked.length) : name === 'exam-judge' ? says.judge(o) : { started: true, notChecked: [], answers: [...o.task.matchAll(/^- "([^"]+)": /gm)].map(m => ({ id: m[1], met: says.walk(m[1]), why: 'looked', how: 'opened it' })) };
    return { outcome: 'finished', session: o.id, agent: o.choice.adapter.id, model: 'large', usedModel: null, log: 'none', answer: JSON.stringify(answer) };
  };
  const at = () => exam.here(cwd), commit = (name, text, message = name) => { fs.mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true }); fs.writeFileSync(path.join(cwd, name), text); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', message); return git(cwd, 'rev-parse', 'HEAD').trim(); };
  return {
    ...agent, cwd, outside, asked, says, planned, commit, file, run,
    prepare: (id = 'd1') => exam.prepare(id, file, outside, { run }), start: async (id = 'd1') => exam.begin(id, await at()),
    examine: async (more = {}, id = 'd1') => exam.examine(id, { commit: 'HEAD', ...more }, await at(), { run }),
    measured: async (value, id = 'd1') => { const f = path.join(outside, 'measured.json'); fs.writeFileSync(f, JSON.stringify({ schemaVersion: 1, ...value })); return exam.measured(id, f, outside, await at()); },
    second: async (id = 'd1') => exam.judgedByAgent(id, await at(), { run }), person: async (name, more = {}, id = 'd1') => exam.judgedByPerson(id, name, more, await at()),
    status: async id => exam.status(id, await at()), words: (id = 'd1') => tests.testsOf(NAME, id).map(x => x.id.split('-').at(-1)), closed: (...more) => tests.place(NAME, 'd1', ...more),
    async begun() { await this.prepare(); await this.start(); return this; },
  };
}
module.exports = { examProject, written, NAME, BRIEF };
