'use strict';
// A project with a ready commit, and a stand-in for the reviewer that answers as the test says. One at a time in a test file.
const fs = require('fs'), path = require('path');
const { fakeAgent, acceptBans } = require('./fake-agent.js');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { filesIn } = require('./helpers.js');

const CRITERIA = [{ id: 'a1', statement: 'The report has a sum', proof: 'check:unit' }];
const packageFile = (acceptance = CRITERIA) => JSON.stringify({ schemaVersion: 1, id: 'p-1', title: 'A sum', component: 'core', goal: 'The report shows a sum', exclusions: ['No new colours'], source: null, acceptance, needs: [], touches: ['src.txt'], environment: [], size: 'S', priority: 1, approved: true, unattended: false, waitsFor: null });
const answer = more => ({ asOrdered: 'Yes.', wellBuilt: 'Yes.', findings: [], acceptance: [{ id: 'a1', visible: false, met: 'yes', why: 'the check shows it' }], notChecked: ['the speed'], ...more });
const finding = more => ({ severity: 'major', path: 'src.txt', line: 1, claim: 'The sum is wrong', why: 'With no entry it says 1', suggestion: 'Begin with 0', ...more });
// The two answers of a security pass.
const secure = more => ({ looked: 'The one way in.', findings: [], notChecked: [], ...more });
const weakness = more => ({ ...finding({ claim: 'Anybody reads the sum of others', why: 'Send another number, and the code reads its row' }), entry: 'Anybody, with the field "id"', effect: 'The sums of all others', ...more });
const tested = (...results) => ({ answers: results.map((r, i) => ({ id: i + 1, why: 'Followed step by step', path: 'src.txt', line: 1, ...(typeof r === 'string' ? { result: r } : r) })) });
const file = '.wizzed/packages/p-1.json';

// `review(answers)`: each answer is an object, or a text that is given as it is. One per session; the last one repeats. The sessions of a
// security pass have lists of their own, `security(find, refute)`, and without them they find nothing.
// The package file is on the target branch already, as in a real project. Inside the change it would make every change protected.
async function reviewable(t, { checks = [node('unit', '')], change, files = {}, criteria, ready = true } = {}) {
  const onTarget = at => { fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true }); fs.writeFileSync(path.join(at, file), packageFile(criteria)); };
  const agent = fakeAgent(t), project = await claimed(t, checks, { change: (p, at) => { onTarget(at); change?.(p, at); }, files: { 'src.txt': 'new\n', [file]: packageFile(criteria), ...files } });
  acceptBans(project.home, []);
  const answering = path.join(agent.folder, 'answering.js'), PATH = Object.entries(process.env).find(([k]) => k.toUpperCase() === 'PATH')[1];
  // The answer depends on how many sessions there were. `note` holds what the reviewer saw of its two folders.
  fs.writeFileSync(answering, `const fs = require('fs'), path = require('path');
module.exports = ({ folder, note }) => { const kindOf = input => input.includes('## The findings to test') ? 'refute' : input.includes('## Why this change gets a security pass') ? 'find' : 'general', kind = kindOf(note.input);
  const list = JSON.parse(fs.readFileSync(path.join(folder, 'answers.json'), 'utf8'))[kind], n = fs.readdirSync(path.join(folder, 'seen')).filter(f => f.endsWith('session.json') && kindOf(JSON.parse(fs.readFileSync(path.join(folder, 'seen', f), 'utf8')).input) === kind).length;
  const all = p => fs.readdirSync(p, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(p, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort(), more = note.words.flatMap((w, i) => note.words[i - 1] === '--add-dir' ? [w] : []);
  fs.writeFileSync(path.join(folder, 'saw.json'), JSON.stringify([note.cwd, ...more].map(p => ({ place: p, files: Object.fromEntries(all(p).map(f => [f, fs.readFileSync(path.join(p, f), 'utf8').slice(0, 400)])) }))));
  const a = list[Math.min(n, list.length) - 1]; module.exports.answer = typeof a === 'string' ? a : JSON.stringify(a); };`);
  const env = { ...SESSION, PATH };
  const done = ready ? await project.final(env) : null;
  let pass = { find: [secure()], refute: [tested('hypothesis')] };
  const say = (...answers) => { fs.writeFileSync(path.join(agent.folder, 'answers.json'), JSON.stringify({ general: answers, ...pass })); agent.be({ session: { run: answering } }); };
  const reviews = () => { const place = path.join(project.home, '.wizzed', 'records', 'reviews'); return fs.existsSync(place) ? filesIn(place).map(f => JSON.parse(fs.readFileSync(f, 'utf8'))) : []; };
  return { ...project, agent, env, done, reviews, security: (find, refute) => { pass = { find, refute: refute ?? pass.refute }; }, sessions: () => agent.seen('session'), saw: () => JSON.parse(fs.readFileSync(path.join(agent.folder, 'saw.json'), 'utf8')),
    packet: () => project.wz(['review', '--packet'], env), review: (...answers) => { say(...answers); return project.wz(['review'], env); }, final: () => project.final(env) };
}

module.exports = { reviewable, answer, finding, secure, weakness, tested, packageFile, CRITERIA, file, node };
