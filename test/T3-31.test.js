'use strict';
// R3-31: a decision record says how it is kept: by a named check, or by review only with the reason. The check is a program of the project;
// a sample rule here shows that a change against the decision fails, and that the message names the right way.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const design = require('../core/design.js');
const { command } = require('../core/engines.js');
const { capture } = require('../core/process.js');
const { real } = require('./real-engines.js');
const { tempFolder } = require('./helpers.js');
const { readRecord } = require('../core/qualities.js');
const { objectiveProject, json } = require('./objective-project.js');
const { reviewable } = require('./review-project.js');
const record = require('./design-record.js');
const SMALL = record.SMALL.replace(/^Paths: .*\n/m, ''); // These tests say themselves which files it is about.

const profile = { checks: [{ id: 'layers', run: ['node', 'rules/layers.js'], cwd: '.' }], classes: { protected: ['rules/**'] }, facts: {} };
const judged = (kept, p = profile) => { const text = SMALL.replace('Kept by: check:unit', () => kept), r = design.judge(design.read(text), readRecord(text), { profile: p, works: new Map() }, 'd.md'); return [r.faults.map(f => f.message), r.notes.map(n => n.message)]; };

test('T3-31: a record names its check, or says why only a review can keep it', () => {
  assert.deepEqual(judged('Kept by: check:layers'), [[], []]);
  assert.deepEqual(judged('Kept by: `check:layers`.'), [[], []]);
  assert.deepEqual(judged('Kept by: by review only, because no command sees whether a text is kind\nPaths: src/texts/**'), [[], []]);
  assert.deepEqual(judged('Kept by: by review only, because no command sees whether a text is kind')[0], ['is kept by review only and does not say for which files ("Paths: src/data/**, …")']);
  // How real sessions wrote it: several checks, a remark behind the name, the files on the same line.
  const two = { ...profile, checks: [...profile.checks, { ...profile.checks[0], id: 'unit' }] };
  for (const good of ['check:layers, check:unit', '`check:layers` and `check:unit`.', 'check:layers. It fails if a page asks the database.', 'check:unit (the test of the pages)']) assert.deepEqual(judged(`Kept by: ${good}`, two), [[], []], good);
  assert.deepEqual(judged('Kept by: check:layers, check:gone')[0], ['is kept by "check:gone", which the profile does not have']);
  assert.deepEqual(judged('Kept by: by review only, because no command sees whether a text is kind. Paths: src/texts/**'), [[], []]);
  for (const bad of ['Kept by: check:layers, but not for pages', 'Kept by: check:layers or a reader', 'Kept by: check:layers later', 'Kept by: by review only', 'Kept by: by review only, because yes', 'Kept by: everybody']) assert.deepEqual(judged(bad)[0], ['must name "check:<id>", or "by review only, because …" with the reason'], bad);
  assert.deepEqual(judged('')[0], ['does not say "Kept by: check:<id>, or "by review only, because …""']);
  assert.deepEqual(judged('Kept by: check:gone')[0], ['is kept by "check:gone", which the profile does not have']);
});
test('T3-31: a rule that anybody may change unseen is named', () => {
  assert.deepEqual(judged('Kept by: check:layers', { ...profile, classes: { protected: [] } }), [[], ['rules/layers.js holds the rule of check:layers and is not under classes.protected']]);
  assert.deepEqual(judged('Kept by: check:layers', { ...profile, checks: [{ id: 'layers', run: ['npm', 'run', 'layers'], cwd: '.' }] }), [[], []], 'a check that names no file');
});

// The decision of the test in the specification.
const RULE = `const fs = require('fs'), bad = fs.readdirSync('src/pages').filter(f => /require\\(.*data\\/store/.test(fs.readFileSync('src/pages/' + f, 'utf8')));
if (bad.length) { console.error(bad.join(', ') + ': a page never talks to the database directly. It asks src/service/, as src/pages/list.js does (docs/decisions/layers.md)'); process.exit(1); }
`;
const LAYERS = SMALL.replace('How pictures of the guests are stored', 'A page never talks to the database directly').replace('Kept by: check:unit', 'Kept by: check:layers');
test('T3-31: a change against the decision fails, and the message names the right way', async t => {
  const p = await objectiveProject(t), wizzed = JSON.parse(p.git('show', 'main:wizzed.json'));
  wizzed.checks.push({ ...wizzed.checks[0], id: 'layers', run: ['node', 'rules/layers.js'], when: ['src/**'] });
  wizzed.classes.protected.push('rules/**');
  p.commit({ 'wizzed.json': json(wizzed), 'rules/layers.js': RULE, 'src/pages/list.js': "require('../service/list.js');\n", 'docs/decisions/layers.md': LAYERS });
  p.git('checkout', '-q', '-b', 'work');
  const run = async text => { p.commit({ 'src/pages/new.js': text }); const r = await p.wz(null, 'check'), mine = r.data.results.find(c => c.check === 'layers'); return [mine.result, mine.result === 'failed' ? fs.readFileSync(mine.log, 'utf8') : '']; };
  assert.deepEqual(await run("require('../service/new.js');\n"), ['passed', '']);
  const [result, log] = await run("require('../data/store.js');\n");
  assert.equal(result, 'failed');
  assert.match(log, /new\.js: a page never talks to the database directly\. It asks src\/service\//);
});

test('T3-31: the files of a record are patterns, as they are written', () => {
  const kept = 'by review only, because no command sees whether a text is kind', about = (text, file) => design.forReview([['d.md', SMALL.replace('Kept by: check:unit', () => text)]], [file]).length;
  for (const text of [`Kept by: ${kept}\nPaths: src/texts/**`, `Kept by: ${kept}. Paths: src/texts/**`, `**Kept by:** ${kept}\n**Paths:** other/*, \`src/texts/**\``, `Kept by: ${kept}\nPaths:\n- src/texts/**`]) assert.deepEqual([about(text, 'src/texts/a/b.md'), about(text, 'src/a.md')], [1, 0], text);
});

test('T3-31: the reviewer gets the records that no command keeps, if they concern a changed file', async t => {
  const record = SMALL.replace('Kept by: check:unit', 'Kept by: by review only, because no command sees whether a text is kind\nPaths: src.txt'), other = record.replace('Paths: src.txt', 'Paths: other/**');
  const p = await reviewable(t, { change: (_, at) => { for (const [f, text] of [['kind', record], ['other', other]]) fs.writeFileSync(path.join(at, `${f}.md`), text); } }), { data } = await p.packet();
  assert.match(data.packet, /## Decisions that only a review keeps\n\n.*\n- kind\.md: no command sees whether a text is kind\n/);
  assert.ok(!data.packet.includes('other.md: '));
});

// The engine that Wizzed brings for such rules, with the ways round it that were found while it was tried.
const planted = require('../engines/cases/rules.js');
test('T3-31: a rule for the engine keeps a decision, and nothing in the code switches it off', { skip: real.skip }, async t => {
  const home = tempFolder(t), cwd = tempFolder(t), rules = Object.keys(planted.RULES), breaks = Object.fromEntries(Object.values(planted.BREAKS));
  real.install(home, 'rules'); spawnSync('git', ['init', '-q', cwd], { windowsHide: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home }, call = async (...names) => { const { words, env: own } = await command(['wz:decision-rules', ...names], env); return capture(words, { cwd, env: own }); };
  planted.write(cwd, { ...planted.RULES, ...planted.FINE });
  const quiet = await call(...rules);
  assert.equal(quiet.exitCode, 0, quiet.stdout + quiet.stderr);
  assert.match(quiet.stdout, /rules\/js\.yml: kept, in \d files/); assert.match(quiet.stdout, /rules\/py\.yml: it looked at no file/);
  planted.write(cwd, breaks);
  const bad = await call(...rules);
  assert.equal(bad.exitCode, 1); for (const file of Object.keys(breaks)) assert.ok(bad.stdout.includes(`${file}:1: The page never reads the database directly. ${planted.RIGHT_WAY}`), file);
  // A comment, a hiding file, and a rule that gives itself no weight.
  for (const f of Object.keys(breaks)) fs.rmSync(path.join(cwd, f));
  const [file, text] = planted.BREAKS['a module that is asked for'], js = 'rules/js.yml';
  planted.write(cwd, { [file]: `// ast-grep-ignore\n${text}` });
  const muted = await call(js); assert.equal(muted.exitCode, 1); assert.match(muted.stdout, /a\.js:2: .* \(a comment does not switch this rule off\)/);
  planted.write(cwd, { [file]: text, '.ignore': 'src/page/\n' }); assert.equal((await call(js)).exitCode, 1, 'a file ".ignore" hides nothing');
  planted.write(cwd, { [js]: planted.RULES[js].replace('severity: error\n', '') }); assert.equal((await call(js)).exitCode, 1, 'a rule without a weight');
  planted.write(cwd, { 'rules/broken.yml': 'id: x\n' }); assert.equal((await call('rules/broken.yml')).exitCode, 2);
  assert.equal((await call('rules/gone.yml')).exitCode, 2); assert.equal((await call()).exitCode, 2);
});
