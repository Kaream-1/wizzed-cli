'use strict';
// R3-58: the guide names everything that this release has, and nothing that it does not have. The guide itself is printed by wz.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { root, tempFolder, copyTree, wz } = require('./helpers.js');
const { PARTS } = require('../core/guide.js');

const RELEASE = ['core', 'adapters', 'schema', 'engines', 'install', 'packs', 'skills', 'templates', 'workflows', 'Tools', 'package.json'];

test('T3-58 the guide agrees with the release, and each planted fault fails the build', t => {
  const cwd = tempFolder(t);
  for (const part of RELEASE) copyTree(path.join(root, part), path.join(cwd, part));
  const look = () => { const r = spawnSync(process.execPath, ['Tools/check-guide.js'], { cwd, encoding: 'utf8' }); return { exitCode: r.status, said: (r.stdout + r.stderr).trim().split(/\r?\n/) }; };
  const good = look();
  assert.equal(good.exitCode, 0, good.said.join('\n')); assert.match(good.said.at(-1), /^no errors: 7 parts, \d+ commands and options, \d+ kinds of file$/);

  // All planted at once, because each run takes seconds; every one must be named by itself.
  const change = (file, from, to) => { const place = path.join(cwd, file), text = fs.readFileSync(place, 'utf8').replaceAll('\r\n', '\n'); assert.ok(text.includes(from), `${file}: ${from}`); fs.writeFileSync(place, text.replace(from, () => to)); };
  const guide = (part, from, to) => change(`skills/wizzed/guide/${part}.md`, from, to), wanted = [], plant = (says, work) => { wanted.push(says); work(); };
  // The release has something without a place in the guide.
  plant(/guide: wz planted has no place/, () => change('core/cli.js', 'const commands = {', "const commands = {\n  planted: { usage: 'wz planted', words: [0, 0], options: { deep: { type: 'boolean' } }, run: () => ({}) },"));
  wanted.push(/guide: wz planted --deep has no place/);
  plant(/trouble\.md: the exit code 7 has no row/, () => change('core/envelope.js', 'limit: 6', 'limit: 6, planted: 7'));
  plant(/find\.md: the kind of file planted has no row/, () => fs.copyFileSync(path.join(cwd, 'schema', 'goals.schema.json'), path.join(cwd, 'schema', 'planted.schema.json')));
  plant(/find\.md: the skill planted has no row/, () => { fs.mkdirSync(path.join(cwd, 'skills', 'planted')); fs.writeFileSync(path.join(cwd, 'skills', 'planted', 'SKILL.md'), 'x'); });
  // The guide names something that the release does not have.
  plant(/start\.md:\d+: wz has no command "invented"/, () => guide('start', '`wz doctor`', '`wz invented`'));
  plant(/start\.md:\d+: "wz state" has no option --invented/, () => guide('start', '`wz state`', '`wz state --invented`'));
  plant(/trouble\.md:\d+: this release has no code or setting NEVER_SAID/, () => guide('trouble', '`WAITS`', '`NEVER_SAID`'));
  plant(/trouble\.md:\d+: this release has no exit code 9/, () => guide('trouble', '| `6` | A limit is reached', '| `9` | Nothing | Nothing |\n| `6` | A limit is reached'));
  plant(/create\.md:\d+: the release has no templates\/invented\.md/, () => guide('create', '<release>/templates/agents-block.md', '<release>/templates/invented.md'));
  plant(/start\.md:\d+: the guide has no part "invented"/, () => guide('start', '`wz --guide drive`', '`wz --guide invented`'));
  // A step without a person, with an unknown one, without a command, without an end.
  plant(/drive\.md:\d+: "Who" is empty/, () => guide('drive', '| 1 Understand the wish | you |', '| 1 Understand the wish | |'));
  plant(/drive\.md:\d+: "somebody" is none of owner, you, wz, session/, () => guide('drive', '| 3 Write the package | you |', '| 3 Write the package | somebody |'));
  plant(/drive\.md:\d+: names no command/, () => guide('drive', '| `git merge <branch>` |', '| Merge it |'));
  plant(/drive\.md:\d+: "Finished when" is empty/, () => guide('drive', '| It shows the package as open and names no fault |', '| |'));
  // Examples and sections.
  plant(/create\.md:\d+: size .*"XL"/, () => guide('create', '"size": "S", "priority": 50, "approved"', '"size": "XL", "priority": 50, "approved"'));
  plant(/create\.md:\d+: "Goals" has no section/, () => guide('create', '\n## Goals\n', '\n## Aims\n'));
  plant(/start\.md: has no section "What this release cannot do"/, () => guide('start', '## What this release cannot do', '## Other things'));
  plant(/roles\.md:\d+: leads out of the guide/, () => guide('roles', 'You are no special kind', 'See [use](../../../docs/use.md). You are no special kind'));
  plant(/find\.md: has 2\d\d lines, at most 199/, () => fs.appendFileSync(path.join(cwd, 'skills', 'wizzed', 'guide', 'find.md'), 'x\n\n'.repeat(80)));
  const bad = look();
  assert.equal(bad.exitCode, 1);
  for (const says of wanted) assert.equal(bad.said.filter(l => says.test(l)).length, 1, `${says}\n${bad.said.join('\n')}`);
  assert.equal(bad.said.at(-1), `${wanted.length} errors`, bad.said.join('\n'));
});

test('T3-58 wz prints the part that is asked for, in every folder, and changes nothing', t => {
  const home = tempFolder(t), cwd = tempFolder(t), ask = (...words) => { const r = wz(['--guide', ...words, '--json'], { cwd, home }); return { ...r, value: JSON.parse(r.stdout) }; };
  for (const [part, r] of [...Object.keys(PARTS).map(p => [p, ask(p)]), ['start', ask()]]) {
    assert.equal(r.exitCode, 0, r.stdout); assert.equal(r.value.data.part, part);
    assert.equal(r.value.data.text, fs.readFileSync(path.join(root, 'skills', 'wizzed', 'guide', `${part}.md`), 'utf8').replaceAll('\r\n', '\n').trimEnd());
  }
  const plain = wz(['--guide'], { cwd, home }).stdout;
  assert.ok(plain.includes(`node "${root.replaceAll('\\', '/')}/core/cli.js"`), plain);
  for (const p of Object.keys(PARTS)) assert.ok(plain.includes(`wz --guide ${p}`), p);
  assert.deepEqual([fs.readdirSync(home), fs.readdirSync(cwd)], [[], []]);
});

test('T3-58 the reasons that the guide names for a return are those that wz accepts', () => {
  const line = fs.readFileSync(path.join(root, 'skills', 'wizzed', 'guide', 'drive.md'), 'utf8').split(/\r?\n/).find(l => l.startsWith('- `return` and `reject` need'));
  const named = [...line.split('.')[0].split(':')[1].matchAll(/`([a-z-]+)`/g)].map(m => m[1]);
  assert.deepEqual(named, require('../core/decide.js').REASONS);
});
