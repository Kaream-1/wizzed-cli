'use strict';
// R2-08: the class follows section 6. The highest rule wins.
const { describe, test } = require('node:test'), assert = require('assert');
const { claimed, node } = require('./claimed-project.js');
const { classify } = require('../core/class.js');
const sample = require('./sample-profile.js');

const profile = sample();
Object.assign(profile.facts, { regulated: 'no', money: 'yes', irreversible: 'yes', personalData: 'yes' });
profile.factPaths = { money: ['src/pay/**'], irreversible: ['src/delete/**', 'src/publish/*.js'], personalData: ['src/people/**'] };
profile.classes = { careful: ['src/shared/**', 'src/pay/texts/**'], protected: ['migrations/**', 'access/**', 'hosting/**'] };

const table = [
  ['no change', [], 'ordinary'],
  ['a usual file', ['src/a.js'], 'ordinary'],
  ['many usual files', ['src/a.js', 'docs/b.md', 'test/c.js', 'README.md'], 'ordinary'],
  ['a careful path of the project', ['src/shared/a.js'], 'careful'],
  ['a careful path among usual ones', ['src/a.js', 'src/shared/deep/a.js', 'README.md'], 'careful'],
  ['the list of copied components', ['third-party.json'], 'careful'],
  ['a list of the same name further down', ['src/third-party.json'], 'ordinary'],
  ['a migration', ['migrations/7.sql'], 'protected'],
  ['access rules', ['access/roles.yaml'], 'protected'],
  ['infrastructure', ['hosting/server.conf'], 'protected'],
  ['the CI of the project', ['.github/dependabot.yml'], 'protected'],
  ['the CI of a system that the profile does not name', ['.gitlab-ci.yml'], 'protected'],
  ['the profile', ['wizzed.json'], 'protected'],
  ['a file of the same name further down', ['examples/wizzed.json'], 'ordinary'],
  ['a package file', ['.wizzed/packages/p-1.json'], 'protected'],
  ['the rules for what comes in', ['.wizzed/intake.json'], 'protected'],
  ['instructions for agents', ['AGENTS.md'], 'protected'],
  ['instructions for agents in a deeper folder', ['src/pages/CLAUDE.md'], 'protected'],
  ['settings of an agent', ['.claude/settings.json'], 'protected'],
  ['a path that touches money', ['src/pay/card.js'], 'protected'],
  ['a path that deletes', ['src/delete/all.js'], 'protected'],
  ['a path that publishes', ['src/publish/now.js'], 'protected'],
  ['a path beside one that publishes', ['src/publish/texts/now.js'], 'ordinary'],
  ['careful and protected: the highest wins', ['src/shared/a.js', 'migrations/7.sql'], 'protected'],
  ['careful by a path, protected by a fact', ['src/pay/texts/a.md'], 'protected'],
];
for (const [name, paths, expected] of table) test(`T2-08 ${name}`, () => assert.equal(classify(profile, paths).class, expected));

test('T2-08 every rule that applies is named with its paths', () => {
  assert.deepEqual(classify(profile, ['src/pay/texts/a.md', 'migrations/7.sql', 'x']).reasons, [
    { class: 'careful', rule: 'classes.careful', paths: ['src/pay/texts/a.md'] },
    { class: 'protected', rule: 'classes.protected', paths: ['migrations/7.sql'] },
    { class: 'protected', rule: 'facts.money is yes', paths: ['src/pay/texts/a.md'] },
  ]);
});

test('T2-08 a fact that is yes without paths counts for the whole project, also one that the project added', () => {
  for (const change of [p => { p.facts.health = 'yes'; }, p => { p.facts.health = 'yes'; p.factPaths.health = []; }, p => { p.facts.children = 'yes'; }]) {
    const p = structuredClone(profile); change(p);
    assert.equal(classify(p, ['README.md']).class, 'protected');
  }
});

describe('T2-08', { concurrency: 2 }, () => {
  const checks = [node('match', ''), node('other', '', { when: ['elsewhere/**'] }), node('long', '', { when: ['elsewhere/**'], stage: 'full' }), node('trip', '', { stage: 'journey' })];
  const ran = r => r.data.results.map(x => x.check);
  test('T2-08 an ordinary change needs the checks that match', async t => {
    const p = await claimed(t, checks), r = await p.final();
    assert.deepEqual([r.exitCode, r.data.class.class, ran(r), r.data.ready], [0, 'ordinary', ['match', 'trip'], true]);
  });
  test('T2-08 a careful or protected change needs all checks of the project', async t => {
    const p = await claimed(t, checks, { files: { 'migrations/1.sql': 'x' } }), working = await p.wz(['check']), r = await p.final(), s = await p.status();
    assert.deepEqual([working.data.class.class, ran(working), working.data.later], ['protected', ['match'], ['other', 'long', 'trip']]);
    assert.deepEqual([r.exitCode, r.data.class.class, ran(r)], [0, 'protected', ['match', 'other', 'long', 'trip']]);
    assert.deepEqual([s.data.class, s.data.checks.map(c => c.check), s.data.ready], [r.data.class, ran(r), true]);
  });
});
