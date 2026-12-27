'use strict';
// R3-03: a skill promises nothing that only its text enforces. Each "must" names its command or check, and all are listed for the reviewer.
const test = require('node:test'), assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const { root } = require('./helpers.js');
const { project, skill } = require('./skill-project.js');

const cases = [
  ['The tests must pass: `wz check --final` shows it.', true], ['You must not stop before `wz claim --release`.', true], ['It must hold `check:export-e2e`.', true], ['A claim must exist. `wz state` shows it.', false],
  ['The tests must pass.', false], ['It must pass `wz nonsense`.', false], ['It must pass `npm test`.', false], ['This guarantees order.', false], ['You MUST read it.', false],
  ['The word `must` alone.', true], ['Mustard is no rule.', true], ['A long sentence that\nmust be followed.', false], ['- one must\n- two with `wz check`', false],
  ['```\nmust\n```', true], ['| must | `wz check` |', true],
];
test('T3-03 a "must" without a command or check that exists is found', t => {
  const p = project(t);
  for (const [text, good] of cases) {
    p.put('skills/tidy/SKILL.md', skill('tidy', text));
    assert.equal(p.faults().length, good ? 0 : 1, `${text}\n${p.faults()}`);
    if (!good) assert.match(p.faults()[0], /^skills\/tidy\/SKILL\.md:6: says "must" but names no command/);
  }
});

test('T3-03 the command lists every "must" for the reviewer and ends with 1 if one has nothing behind it', t => {
  const p = project(t), run = (...words) => { const r = spawnSync(process.execPath, [path.join(root, 'Tools/check-skills.js'), ...words, p.root], { encoding: 'utf8' }); return [r.status, r.stdout.trim().split(/\r?\n/)]; };
  p.put('skills/tidy/SKILL.md', skill('tidy', 'It must pass `wz check`.'));
  assert.deepEqual(run('--promises'), [0, ['skills/tidy/SKILL.md:6: It must pass `wz check`.', 'note: skills/tidy/SKILL.md: changed after its last trial; the result is that of the older text', 'no errors: 1 skills, 0 borrowed texts, about 13 tokens in every session']]);
  p.put('skills/tidy/more.md', 'It must be quick.');
  const [exit, said] = run();
  assert.equal(exit, 1); assert.equal(said.at(-1), '1 error'); assert.match(said.at(-2), /^skills\/tidy\/more\.md:1: says "must"/);
});
