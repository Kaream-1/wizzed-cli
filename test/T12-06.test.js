'use strict';
// R12-06: a failure that is known in this project brings the earlier cause and repair to the repair and the diagnose session, as a hypothesis.
const test = require('node:test'), assert = require('assert');
const fs = require('fs');
const { runProject, NAME } = require('./run-project.js');
const { diagnosis, counted } = require('./failures.js');
const { decide } = require('../core/decide.js');
const { load } = require('../core/profile.js');
const lessons = require('../core/lessons.js'), outcome = require('../core/outcome.js');

const packages = Object.fromEntries(['p-1', 'p-2', 'p-3'].map(n => [n, { touches: ['**'] }]));
const broken = { files: { 'broken-1': 'x', 'p/a.txt': '1' } }, still = { files: { 'p/a.txt': '2' } }, right = { files: { 'broken-1': null, 'p/a.txt': '3' } };
const OTHER = { cause: 'Another cause with the same words', approach: 'Look at the list' };
const settle = async p => { const { target, profile } = await load(p.cwd); return outcome.settle({ root: p.cwd, target, profile, commit: target.commit, branch: 'main' }); };
const builds = p => p.agent.seen('session').map(s => s.input), KNOWN = /## Known failure\n(- .*\n)+/;

test('T12-06: the same failure in a later package', async t => {
  const p = await runProject(t, { packages, work: [broken, still, right], agent: { diagnose: [diagnosis()] } });
  const first = p.ok(await p.run('p-1')).data;
  assert.ok(builds(p).every(i => !KNOWN.test(i)), 'its own failure is no earlier one');
  await decide({ project: NAME, type: 'change', name: 'p-1', commit: first.commit, level: 'ordinary', decision: 'accept', details: {} }, '');
  const { outcomes: [o] } = await settle(p), f = o.failures.at(-1);
  assert.deepEqual([f.cause.text, f.repaired], [diagnosis().answer.cause, first.commit]);
  // A lesson that is not finished is never what a session gets.
  await lessons.add(NAME, () => [{ status: 'candidate', package: 'p-1', trigger: 'same-failure', lesson: 'PLANTED LESSON', cause: 'PLANTED CAUSE', evidence: ['x'], notWhen: 'never', appliesTo: { steps: [], technology: [], traits: [], paths: [], check: 'unit', fingerprint: f.fingerprint }, reach: 'project', form: 'none', formRef: null, outsideText: false, feedback: 'none', replaces: null, until: null, states: { faulty: null, repaired: null } }]);

  // The same words, but this time the cause is another one.
  // The stand-in counts its sessions over all runs, so each list begins with those that are over.
  const before = counted(p), over = () => Array(counted(p)[0]).fill({});
  p.does(...over(), broken, still, right); p.be({ diagnose: [diagnosis(OTHER)] });
  const second = p.ok(await p.run('p-2')).data;
  assert.equal(second.state, 'finished');
  const [, repair, after] = builds(p).slice(before[0]), asked = p.agent.seen('diagnose').at(-1).input;
  for (const text of [repair, asked]) {
    const [known] = KNOWN.exec(text);
    assert.match(known, /unit failed in the same way in p-1\. Cause there, proven by a diagnose session: wizzed\.json: The file broken-1/);
    assert.match(known, new RegExp(`git diff ${f.commit} ${f.repaired}`));
    assert.match(known, /This is a hypothesis.*Confirm it here.*\[hypothesis; outcome of p-1; /);
    assert.ok(!text.includes('PLANTED'));
  }
  assert.ok(!KNOWN.test(builds(p)[before[0]]), 'nothing had failed yet');
  assert.ok(after.includes(`Cause: wizzed.json:1: ${OTHER.cause}`), 'what this package proved itself goes on');

  // The same failure, known only in another project.
  fs.renameSync(p.at('records', 'outcomes', `${NAME}.jsonl`), p.at('records', 'outcomes', 'other-project.jsonl'));
  p.does(...over(), broken, right);
  const from = counted(p)[0];
  p.ok(await p.run('p-3'));
  assert.ok(builds(p).slice(from).every(i => !KNOWN.test(i)));
  // A damaged file does not stop the work.
  fs.writeFileSync(p.at('records', 'outcomes', `${NAME}.jsonl`), '{"schemaVersion":1}\n');
  assert.deepEqual(await require('../core/known-failures.js').entries({ root: p.cwd, profile: { project: NAME } }, 'p-3', [{ class: 'F3', prints: [`unit:${f.fingerprint}`] }]), []);
});
