'use strict';
// R10-07: an interface contract has a version, examples, failure cases, and tests that both sides run.
const test = require('node:test'), assert = require('assert');
const { parseInterface, misfits } = require('../core/objectives.js');
const { matches } = require('../core/paths.js');
const { objectiveProject, json } = require('./objective-project.js');

const FILE = 'contracts/report.json';
const agreed = (change = () => {}) => {
  const c = { schemaVersion: 1, name: 'report', version: '1.0', owner: 'writer', users: ['reader'], kind: 'file', definition: 'contracts/report/form.txt',
    examples: [{ what: 'Two rows', file: 'contracts/report/two.txt' }], failures: [{ what: 'No rows', expected: 'The word "empty"', file: 'contracts/report/none.txt' }, { what: 'The disk is full', expected: 'No file at all' }],
    tests: [{ component: 'writer', check: 'writes' }, { component: 'reader', check: 'reads' }], breaking: ['Another sign between two values'] };
  change(c);
  return c;
};
const faults = change => { try { parseInterface(json(agreed(change)), 'c', 'report'); return []; } catch (e) { return e.errors.map(x => x.message); } };

test('T10-07 what an interface contract must have', () => {
  assert.deepEqual(faults(), []);
  for (const [change, wanted] of [
    [c => { delete c.version; }, /version: is missing/], [c => { c.version = 'newest'; }, /version: "newest" is not/], [c => { c.examples = []; }, /examples: needs at least 1/], [c => { c.failures = []; }, /failures: needs at least 1/],
    [c => { c.tests.pop(); }, /tests: needs at least 2/], [c => { c.breaking = []; }, /breaking: needs at least 1/], [c => { c.users = ['reader', 'printer']; }, /"printer" has no test/],
    [c => { c.tests[1].check = 'writes'; }, /tests\[1\]\.check: "writes" is already used/], [c => { c.tests.push({ component: 'nobody', check: 'x' }); }, /"nobody" is neither/], [c => { c.users.push('writer'); }, /"writer" is the owner/], [c => { c.name = 'other'; }, /must be "report"/],
  ]) { const found = faults(change); assert.equal(found.length, 1, found.join('\n')); assert.match(found[0], wanted); }
});

// Each side is one line of a program that is tested with the example of the contract.
const side = (id, js) => ({ id, purpose: 'behaves', run: [process.execPath, '-e', js], cwd: '.', when: ['contracts/**', `${id}/**`], needs: [], stage: 'fast', timeoutSeconds: 60 });
const read = 'const f = require("fs"), example = f.readFileSync("contracts/report/two.txt", "utf8");';
const setUp = p => {
  p.components = ['writer', 'reader'].map(id => ({ id, path: id, kind: 'part', runsOn: [], packs: [], familiar: true }));
  p.checks = [side('writes', `${read} process.exit([[1, 2], [3, 4]].map(x => x.join(f.readFileSync("writes/sign.txt", "utf8"))).join("\\n") === example ? 0 : 1)`), side('reads', `${read} process.exit(example.split("\\n")[1].split(f.readFileSync("reads/sign.txt", "utf8"))[1] === "4" ? 0 : 1)`)];
};
const files = { [FILE]: json(agreed()), 'contracts/report/form.txt': 'Rows of values with ; between them', 'contracts/report/two.txt': '1;2\n3;4', 'contracts/report/none.txt': 'empty', 'writes/sign.txt': ';', 'reads/sign.txt': ';' };

test('T10-07 it must fit to the project', () => {
  const profile = { components: [], checks: [] }, all = Object.keys(files), found = (change, value = agreed()) => { const p = structuredClone(profile); setUp(p); change?.(p); return misfits(value, p, all, matches).map(f => `${f.path}: ${f.message}`); };
  assert.deepEqual(found(), []);
  assert.deepEqual(found(p => { p.checks.pop(); }), ['tests[1].check: the profile has no check "reads"']);
  assert.deepEqual(found(p => { p.components.pop(); }), ['tests[1].component: the profile has no component "reader"']);
  assert.deepEqual(found(p => { p.checks[0].when = ['writes/**', 'contracts/*.json']; }), ['tests[0].check: "writes" does not run when contracts/report/form.txt, contracts/report/two.txt, contracts/report/none.txt changes']);
  assert.deepEqual(found(null, agreed(c => { c.examples[0].file = 'contracts/gone.txt'; })), ['examples[0].file: there is no file contracts/gone.txt']);
});

test('T10-07 break one side: its check fails, and only that one', async t => {
  const p = await objectiveProject(t, { change: setUp });
  p.commit(files);
  const looked = await p.check();
  assert.deepEqual([looked.exitCode, looked.data.interfaces], [0, ['report']]);

  p.git('checkout', '-q', '-b', 'wz/p-1/1');
  p.write({ 'contracts/report/two.txt': '1;2\n5;4' }); // Both sides look at a changed example. One of them does not fit to it.
  const results = r => Object.fromEntries(r.data.results.map(x => [x.check, x.result]));
  assert.deepEqual(results(await p.wz('one', 'check')), { writes: 'failed', reads: 'passed' });
  p.write({ 'contracts/report/two.txt': files['contracts/report/two.txt'], 'reads/sign.txt': ',' });
  const r = await p.wz('one', 'check');
  assert.deepEqual([r.exitCode, results(r)], [1, { reads: 'failed' }]);
  p.write({ 'reads/sign.txt': ';', 'writes/sign.txt': ',' });
  assert.deepEqual(results(await p.wz('one', 'check')), { writes: 'failed' });

  // A file of the project with a similar name is left alone; a broken contract is not.
  p.write({ 'writes/sign.txt': ';', 'contracts/abi.json': '[]', [FILE]: json(agreed(c => { c.examples = []; })) });
  const last = await p.check();
  assert.deepEqual([last.exitCode, last.errors.map(e => e.code), last.warnings.map(w => w.code)], [1, ['INVALID_FILE'], ['NOT_AN_INTERFACE']]);
});
