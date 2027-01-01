'use strict';
// R12-05: a check counts as the form of a lesson only if it fails on the faulty state, passes on the repaired one and is quiet on accepted work.
// Without a proven form a lesson stays a candidate. It is active only when the owner accepted the change that brings its form, and that arrived.
const test = require('node:test'), assert = require('assert');
const { stateProject, NAME } = require('./state-project.js');
const { here } = require('./owner.js');
const { load } = require('../core/profile.js');
const { decide } = require('../core/decide.js');
const accepted = require('../core/accepted.js'), lessons = require('../core/lessons.js'), proof = require('../core/lesson-proof.js');

const script = code => ({ id: 'sum', purpose: 'behaves', run: [process.execPath, 'tests/sum.js'], cwd: '.', when: ['app/**'], needs: [], stage: 'fast', timeoutSeconds: 60, ...code });
const READ = "const t = require('fs').readFileSync('app/sum.txt', 'utf8');";
const LESSON = (more = {}) => ({ status: 'candidate', package: 'p-1', trigger: 'returned', lesson: 'Round at the end', cause: 'app/sum.txt: rounds early', evidence: ['cat app/sum.txt: early'], notWhen: 'whole numbers',
  appliesTo: { steps: ['build'], technology: [], traits: [], paths: ['app/sum.txt'], check: null, fingerprint: null }, reach: 'project', form: 'check', formRef: null, outsideText: false, feedback: 'explicit', replaces: null, until: null, ...more });

test('T12-05: the form of a lesson', async t => {
  here(t);
  const p = await stateProject(t, { packages: { 'p-0': {}, 'p-1': {}, 'p-2': {} }, change: x => { x.tests = { paths: ['tests/**'] }; } }), g = p.git;
  const accept = async (id, sha) => { const target = g('rev-parse', 'main'), base = g('merge-base', 'main', sha); await decide({ project: NAME, type: 'change', name: id, commit: sha, level: 'ordinary', decision: 'accept', details: { target, base, files: await accepted.patchOf(p.cwd, base, sha) } }, ''); g('checkout', '-q', 'main'); g('merge', '-q', '--no-ff', '-m', `Merge ${id}`, sha); };
  const branch = name => g('checkout', '-q', '-b', name, 'main'), at = async () => { const { target, profile } = await load(p.cwd); return { root: p.cwd, target, profile, commit: g('rev-parse', 'HEAD'), branch: g('branch', '--show-current') }; };
  branch('b-0'); await accept('p-0', p.commit({ 'app/sum.txt': 'late, and once\n' }, 'p-0'));
  branch('b-1'); const faulty = p.commit({ 'app/sum.txt': 'early\n' }, 'wrong'), repaired = p.commit({ 'app/sum.txt': 'late\n' }, 'right'); await accept('p-1', repaired);
  const [l1, l2, l3] = await lessons.add(NAME, () => [LESSON({ states: { faulty, repaired } }), LESSON({ package: 'p-0', form: 'none', states: { faulty: null, repaired: null } }), LESSON({ package: 'p-2', form: 'rule', states: { faulty, repaired: null } })]);
  const profile = check => { const x = JSON.parse(g('show', 'main:wizzed.json')); x.checks.push(check); return JSON.stringify(x, null, 2); };
  const wz = (...words) => p.wz(null, 'review', ...words), status = id => lessons.read(NAME).get(id).status;
  const bring = (name, code, more) => { branch(name); p.commit({ 'wizzed.json': profile(script(more)), 'tests/sum.js': code }, name); };

  await t.test('a check that passes on the faulty state is refused', async () => {
    bring('c-1', `${READ} process.exit(0);`);
    const r = await wz('--lesson', l1.id, '--proof', 'check:sum');
    assert.deepEqual([r.exitCode, r.errors[0].code, status(l1.id)], [1, 'LESSON_REFUSED', 'candidate']);
    assert.match(r.errors[0].message, /passes on the faulty state/);
  });
  await t.test('a check with a false alarm on accepted work is refused', async () => {
    bring('c-2', `${READ} process.exit(t === 'late\\n' ? 0 : 1);`);
    const r = await wz('--lesson', l1.id, '--proof', 'check:sum');
    assert.deepEqual([r.exitCode, status(l1.id)], [1, 'candidate']);
    assert.match(r.errors[0].message, /a false alarm on [0-9a-f]{12}, which was accepted/);
  });
  await t.test('a check that cannot run proves nothing', async () => {
    bring('c-3', '', { run: ['no-such-program-here'] });
    assert.deepEqual([(await wz('--lesson', l1.id, '--proof', 'check:sum')).errors[0].code, status(l1.id)], ['LESSON_UNPROVABLE', 'candidate']);
  });
  await t.test('a good check is on trial, and active only after the owner\'s yes and the merge', async () => {
    bring('c-4', `${READ} process.exit(t.startsWith('early') ? 1 : 0);`);
    const r = await wz('--lesson', l1.id, '--proof', 'check:sum');
    assert.deepEqual([r.exitCode, r.data.lesson.status, r.data.lesson.formRef, r.data.lesson.proof.quiet], [0, 'trial', 'check:sum', 2]);
    assert.deepEqual(await proof.activate(await at()), []);
    const sha = g('rev-parse', 'HEAD');
    await accept('p-2', sha);
    assert.deepEqual((await proof.activate(await at())).map(l => [l.id, l.status]), [[l1.id, 'active']]);
    assert.equal((await wz('--lesson', l1.id, '--proof', 'check:sum')).errors[0].code, 'LESSON_CLOSED');
  });
  await t.test('the same change without a yes does not make it active', async () => {
    branch('c-5'); p.commit({ 'RULES.md': 'Round at the end.\n' }, 'rule');
    assert.equal((await wz('--lesson', l3.id, '--proof', 'rule:RULES.md')).data.lesson.status, 'trial');
    g('checkout', '-q', 'main'); g('merge', '-q', '--no-ff', '-m', 'nobody said yes', 'c-5');
    assert.deepEqual([await proof.activate(await at()), status(l3.id)], [[], 'trial']);
  });
  await t.test('a lesson without a form stays a candidate, and a file that the branch does not change is none', async () => {
    branch('c-6'); p.commit({ 'other.md': 'x\n' }, 'other');
    assert.equal((await wz('--lesson', l2.id, '--proof', 'rule:RULES.md')).errors[0].code, 'LESSON_REFUSED');
    assert.equal((await wz('--lesson', l2.id, '--proof', 'check:unit')).errors[0].code, 'LESSON_UNPROVABLE');
    assert.equal((await wz('--lesson', l2.id, '--proof', 'hint:x')).errors[0].code, 'WRONG_USE');
    assert.equal((await wz('--lesson', 'l-999', '--proof', 'check:unit')).errors[0].code, 'UNKNOWN_LESSON');
    assert.equal(status(l2.id), 'candidate');
  });
});
