'use strict';
// A project with a ready commit, and a stand-in for the reviewer that answers as the test says. One at a time in a test file.
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { filesIn } = require('./helpers.js');

const CRITERIA = [{ id: 'a1', statement: 'The report has a sum', proof: 'check:unit' }];
const packageFile = (acceptance = CRITERIA) => JSON.stringify({ schemaVersion: 1, id: 'p-1', title: 'A sum', component: 'core', goal: 'The report shows a sum', exclusions: ['No new colours'], source: null, acceptance, needs: [], touches: ['src.txt'], environment: [], size: 'S', priority: 1, approved: true, unattended: false, waitsFor: null });
const answer = more => ({ asOrdered: 'Yes.', wellBuilt: 'Yes.', findings: [], acceptance: [{ id: 'a1', visible: false, met: 'yes', why: 'the check shows it' }], notChecked: ['the speed'], ...more });
const finding = more => ({ severity: 'major', path: 'src.txt', line: 1, claim: 'The sum is wrong', why: 'With no entry it says 1', suggestion: 'Begin with 0', ...more });
const file = '.wizzed/packages/p-1.json';

// `wz.review(answers)`: each answer is an object, or a text that is given as it is. One per session; the last one repeats.
async function reviewable(t, { checks = [node('unit', '')], change, files = {}, criteria, ready = true } = {}) {
  const agent = fakeAgent(t), project = await claimed(t, checks, { change, files: { 'src.txt': 'new\n', [file]: packageFile(criteria), ...files } });
  const answering = path.join(agent.folder, 'answering.js'), PATH = Object.entries(process.env).find(([k]) => k.toUpperCase() === 'PATH')[1];
  // The answer depends on how many sessions there were. `note` holds what the reviewer saw of its two folders.
  fs.writeFileSync(answering, `const fs = require('fs'), path = require('path');
module.exports = ({ folder, note }) => { const list = JSON.parse(fs.readFileSync(path.join(folder, 'answers.json'), 'utf8')), n = fs.readdirSync(path.join(folder, 'seen')).filter(f => f.endsWith('session.json')).length;
  const all = p => fs.readdirSync(p, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(p, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort(), more = note.words.flatMap((w, i) => note.words[i - 1] === '--add-dir' ? [w] : []);
  fs.writeFileSync(path.join(folder, 'saw.json'), JSON.stringify([note.cwd, ...more].map(p => ({ place: p, files: Object.fromEntries(all(p).map(f => [f, fs.readFileSync(path.join(p, f), 'utf8').slice(0, 400)])) }))));
  const a = list[Math.min(n, list.length) - 1]; module.exports.answer = typeof a === 'string' ? a : JSON.stringify(a); };`);
  const env = { ...SESSION, PATH };
  const done = ready ? await project.final(env) : null;
  const say = (...answers) => { fs.writeFileSync(path.join(agent.folder, 'answers.json'), JSON.stringify(answers)); agent.be({ session: { run: answering } }); };
  const reviews = () => { const place = path.join(project.home, '.wizzed', 'records', 'reviews'); return fs.existsSync(place) ? filesIn(place).map(f => JSON.parse(fs.readFileSync(f, 'utf8'))) : []; };
  return { ...project, agent, env, done, reviews, sessions: () => agent.seen('session'), saw: () => JSON.parse(fs.readFileSync(path.join(agent.folder, 'saw.json'), 'utf8')),
    packet: () => project.wz(['review', '--packet'], env), review: (...answers) => { say(...answers); return project.wz(['review'], env); }, final: () => project.final(env) };
}

module.exports = { reviewable, answer, finding, packageFile, CRITERIA, file, node };
