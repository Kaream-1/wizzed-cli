'use strict';
// R3-31: a decision record says how it is kept: by a named check, or by review only with the reason. The check is a program of the project;
// a sample rule here shows that a change against the decision fails, and that the message names the right way.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const design = require('../core/design.js');
const { readRecord } = require('../core/qualities.js');
const { objectiveProject, json } = require('./objective-project.js');
const { reviewable } = require('./review-project.js');
const { SMALL } = require('./design-record.js');

const profile = { checks: [{ id: 'layers', run: ['node', 'rules/layers.js'], cwd: '.' }], classes: { protected: ['rules/**'] }, facts: {} };
const judged = (kept, p = profile) => { const text = SMALL.replace('Kept by: check:unit', () => kept), r = design.judge(design.read(text), readRecord(text), { profile: p, works: new Map() }, 'd.md'); return [r.faults.map(f => f.message), r.notes.map(n => n.message)]; };

test('T3-31: a record names its check, or says why only a review can keep it', () => {
  assert.deepEqual(judged('Kept by: check:layers'), [[], []]);
  assert.deepEqual(judged('Kept by: `check:layers`.'), [[], []]);
  assert.deepEqual(judged('Kept by: by review only, because no command sees whether a text is kind\nPaths: src/texts/**'), [[], []]);
  assert.deepEqual(judged('Kept by: by review only, because no command sees whether a text is kind')[0], ['is kept by review only and does not say for which files ("Paths: src/data/**, …")']);
  for (const bad of ['Kept by: by review only', 'Kept by: by review only, because yes', 'Kept by: everybody']) assert.deepEqual(judged(bad)[0], ['must name "check:<id>", or "by review only, because …" with the reason'], bad);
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

test('T3-31: the reviewer gets the records that no command keeps, if they concern a changed file', async t => {
  const record = SMALL.replace('Kept by: check:unit', 'Kept by: by review only, because no command sees whether a text is kind\nPaths: src.txt'), other = record.replace('Paths: src.txt', 'Paths: other/**');
  const p = await reviewable(t, { change: (_, at) => { for (const [f, text] of [['kind', record], ['other', other]]) fs.writeFileSync(path.join(at, `${f}.md`), text); } }), { data } = await p.packet();
  assert.match(data.packet, /## Decisions that only a review keeps\n\n.*\n- kind\.md: no command sees whether a text is kind\n/);
  assert.ok(!data.packet.includes('other.md: '));
});
