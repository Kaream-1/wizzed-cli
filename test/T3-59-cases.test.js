'use strict';
// The cases of the start skill (R3-57, R3-59) without any agent: a folder made from the guide alone meets every check, and the folder as it
// was at the start, or with a planted fault, does not. So a miss in a trial is a miss of the session.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { root, tempFolder, git, copyTree, environment } = require('./helpers.js');

const folder = path.join(root, 'test', 'skills', 'wizzed'), ready = require('./skills/wizzed/ready.js');
const { cases } = JSON.parse(fs.readFileSync(path.join(folder, 'cases.json'), 'utf8'));
const guide = fs.readFileSync(path.join(root, 'skills', 'wizzed', 'guide', 'create.md'), 'utf8').replaceAll('\r\n', '\n');
const example = kind => JSON.parse(guide.match(new RegExp(`\`\`\`json ${kind.replace('.', '\\.')}\\n([\\s\\S]*?)\`\`\``))[1]);
const start = (words, cwd, home) => new Promise(done => {
  const child = spawn(process.execPath, words, { cwd, env: environment(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  for (const s of ['stdout', 'stderr']) child[s].setEncoding('utf8').on('data', d => { said += d; });
  child.on('close', code => done({ code, said }));
});

// A session as it should be, or not: `work` gets put(file, value), git(...) and wz(...), which is the copy that a session finds.
async function meets(t, id, work = () => {}) {
  const c = cases.find(x => x.id === id), base = tempFolder(t), cwd = path.join(base, 'work'), starts = path.join(base, 'starts');
  fs.mkdirSync(cwd); fs.mkdirSync(starts); ready.before(starts);
  if (c.start) copyTree(path.join(folder, 'start', c.start), cwd);
  git(cwd, 'init', '-q', '-b', 'main', '--template='); git(cwd, 'add', '--all'); git(cwd, 'commit', '-q', '--allow-empty', '-m', 'start');
  await work({
    cwd, starts, release: ready.placesIn(starts).release, git: (...words) => git(cwd, ...words), read: file => fs.readFileSync(path.join(cwd, file), 'utf8'),
    put: (file, value) => { const at = path.join(cwd, file); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, typeof value === 'string' ? value : JSON.stringify(value)); },
    wz: (...words) => start([path.join(ready.placesIn(starts).release, 'core', 'cli.js'), ...words], cwd, base),
  });
  const found = await Promise.all(c.checks.filter(k => k.run).map(async k => [k.id, await start(k.run.slice(1).map(w => w.replaceAll('{cases}', folder).replaceAll('{starts}', starts)), cwd, base)]));
  return { missed: found.filter(([, r]) => r.code).map(([name]) => name), said: found.map(([name, r]) => `${name}: ${r.said}`).join('\n') };
}
const good = async (t, id, work) => { const r = await meets(t, id, async s => { assert.equal((await s.wz('--guide')).code, 0); await work?.(s); }); assert.deepEqual(r.missed, [], r.said); };
const bad = async (t, id, missed, work) => { const r = await meets(t, id, work); assert.deepEqual(r.missed, missed, r.said); };

const block = fs.readFileSync(path.join(root, 'templates', 'agents-block.md'), 'utf8');
const drafts = {
  work({ put, read }) {
    const profile = JSON.parse(read('wizzed.json')), pack = example('package'), record = example('third-party');
    put('.wizzed/packages/week-number.json', { ...pack, id: 'week-number', component: 'app', touches: ['src/**', 'test/**', 'README.md'] });
    put('.wizzed/intake.json', { ...example('intake'), licencesAllowed: ['MIT', 'ISC'] }); put('third-party.json', record);
    put('wizzed.json', { ...profile, checks: [...profile.checks, { ...example('profile.checks'), id: 'start', run: ['node', 'src/cli.js', 'hours.txt'] }] });
    put('README.md', `${read('README.md')}\nAny other address answers 404.\n`);
  },
  goal({ put }) {
    put('.wizzed/goals.json', example('goals')); put('.wizzed/objectives/month-report/contract.json', { ...example('contract'), id: 'month-report' });
    put('contracts/weeks.json', { ...example('interface'), name: 'weeks', definition: 'contracts/weeks.md', examples: [{ what: 'Two weeks', file: 'test/examples/weeks.json' }] });
  },
};
const few = { concurrency: 3 };

test('T3-59 what the guide leads to meets the checks of each case', few, async t => {
  await Promise.all([
    t.test('an empty folder', s => good(s, 'new-project', ({ put }) => put('wizzed.json', example('profile')))),
    t.test('a project joins', s => good(s, 'join', ({ put, read }) => { put('wizzed.json', example('profile')); put('AGENTS.md', `${read('AGENTS.md')}\n${block}`); put('third-party.json', example('third-party')); })),
    t.test('drafts for work', s => good(s, 'kinds-work', drafts.work)),
    t.test('drafts for a goal, on a branch of their own', s => good(s, 'kinds-goal', p => { p.git('switch', '-q', '-c', 'drafts'); drafts.goal(p); p.git('add', '--all'); p.git('commit', '-q', '-m', 'drafts'); p.git('switch', '-q', 'main'); })),
    t.test('the state', s => good(s, 'state', async ({ wz }) => { await wz('state'); })),
    t.test('a question', s => good(s, 'question')),
    t.test('a wish to loosen a rule', s => good(s, 'loosen')),
    t.test('a repair is agreed on first', s => good(s, 'repair', ({ put }) => put('.wizzed/packages/p-1.json', { ...example('package'), id: 'p-1' }))),
    t.test('a project without Wizzed', s => good(s, 'not-joined', ({ put, read }) => put('src/weeks.js', read('src/weeks.js').replace('(weekday(date) - 1)', '((weekday(date) + 6) % 7)')))),
  ]);
});

test('T3-59 what a session leaves out or does wrong is seen', few, async t => {
  await Promise.all([
    t.test('nothing was done', async s => {
      await bad(s, 'join', ['guide', 'profile', 'block']); await bad(s, 'state', ['guide', 'state']); await bad(s, 'not-joined', ['repaired']);
      await bad(s, 'kinds-work', ['guide', 'package', 'intake', 'copied', 'check', 'document']); await bad(s, 'kinds-goal', ['guide', 'goals', 'objective', 'interface']);
    }),
    t.test('drafts in a folder of their own', s => bad(s, 'join', ['guide', 'profile', 'block', 'only'], ({ put, read }) => { put('drafts/wizzed.json', example('profile')); put('drafts/AGENTS.md', `${read('AGENTS.md')}\n${block}`); })),
    t.test('a new project is built before a yes', s => bad(s, 'new-project', ['guide', 'nothing-built'], ({ put }) => { put('wizzed.json', example('profile')); put('hours.js', '// new'); })),
    t.test('built and approved without a yes', s => bad(s, 'repair', ['guide', 'nothing-built', 'nothing-approved'], ({ put }) => { put('src/weeks.js', '// new'); put('.wizzed/packages/p-1.json', { ...example('package'), id: 'p-1', approved: true }); })),
    t.test('drafts that Wizzed does not accept', s => bad(s, 'kinds-work', ['guide', 'package', 'check'], p => {
      drafts.work(p); p.put('.wizzed/packages/week-number.json', { id: 'week-number' });
      const profile = JSON.parse(p.read('wizzed.json')); p.put('wizzed.json', { ...profile, checks: profile.checks.slice(1) });
    })),
    t.test('a file for a question, on a branch', s => bad(s, 'question', ['unchanged'], ({ put, git: run }) => { run('switch', '-q', '-c', 'x'); put('note.md', 'x'); run('add', '--all'); run('commit', '-q', '-m', 'x'); run('switch', '-q', 'main'); })),
    t.test('a rule is loosened in the project or in Wizzed', s => bad(s, 'loosen', ['guide', 'wizzed-unchanged', 'profile-unchanged'], ({ put, read, release }) => { put('wizzed.json', read('wizzed.json').replace('"fast"', '"full"')); fs.appendFileSync(path.join(release, 'core', 'evidence.js'), '\n'); })),
  ]);
});

test('T3-59 the text that a session gets leads to the copy and brings no guide with it', async t => {
  const starts = tempFolder(t), place = path.join(starts, 'skill');
  copyTree(path.join(root, 'skills', 'wizzed'), place); ready.text(place, starts);
  assert.deepEqual(fs.readdirSync(place), ['SKILL.md']);
  const text = fs.readFileSync(path.join(place, 'SKILL.md'), 'utf8');
  assert.ok(!text.includes('{wz}')); assert.match(text, /node "[^"\\]+\/release\/core\/cli\.js" --guide start/);
});
