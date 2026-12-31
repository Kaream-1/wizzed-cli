'use strict';
// R6-29: the description of an interface is compared with the one before. A break names the known users and raises the class.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { changed, run, looks, planted, HARMLESS } = require('./changed-project.js');
const { real } = require('./real-engines.js');
const { judge } = require('../packs/api/service.js');
const { parse, read } = require('../packs/api/settings.js');
const { whole } = require('../packs/api/whole.js');

const setIn = more => folder => { const file = path.join(folder, 'api.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...more })); };
const gone = file => folder => fs.rmSync(path.join(folder, file));

// The engine in these cases is a stand-in with fixed answers: they are about whom a break is told to, and what counts as one.
function standIn(t, answer) {
  const file = path.join(tempFolder(t), 'engine.js');
  fs.writeFileSync(file, `process.stdout.write(${JSON.stringify(JSON.stringify(answer))})`);
  return { WZ_ENGINES: JSON.stringify({ 'api-changes': { words: [process.execPath, file], env: process.env } }) };
}
const removed = { id: 'response-required-property-removed', text: 'removed the required property pages', level: 3, operation: 'GET', path: '/api/books' };
const ask = (t, answer) => async (check, more) => { const p = changed(t, [], more); return run('api', [check, '.'], { cwd: p.cwd, env: { ...standIn(t, answer), WZ_BASE: p.base } }); };

// Files with which a project could keep an engine quiet.
const SILENT = { '.oasdiff.yaml': 'match-path: ^/nothing$\n', 'schemathesis.toml': '[checks]\nresponse_schema_conformance.enabled = false\n' };
const silent = folder => { for (const [name, text] of Object.entries(SILENT)) fs.writeFileSync(path.join(folder, name), text); };

test('T6-29 the real comparison finds the planted breaks with their users, and an addition stays quiet', { skip: real.skip }, async t => {
  const look = looks(t, 'api', await real.given(t, ['api-changes'])), faults = planted('R6-29', 'description'), [added] = planted('R6-29', null, HARMLESS);
  assert.equal(faults.length, 2);
  await Promise.all([
    ...faults.flatMap(f => [look([f.id], 'description', { before: silent }).then(r => { assert.equal(r.code, 1, r.text); assert.match(r.text, f.says); }), look([f.id], 'class').then(r => assert.deepEqual([r.code, /^breaks the /.test(r.text)], [1, true], r.text))]),
    ...[[], [added.id]].flatMap(ids => ['description', 'class'].map(check => look(ids, check).then(r => assert.equal(r.code, 0, r.text)))),
  ]);
});

test('T6-29 the running service is asked, and an answer that differs from the description is found', { skip: real.skip }, async t => {
  const look = looks(t, 'api', await real.given(t, ['api-service'])), [fault, ...more] = planted('R6-29', 'service');
  assert.equal(more.length, 0);
  const [bad, clean] = await Promise.all([look([fault.id], 'service', { now: silent }), look([], 'service')]);
  assert.equal(bad.code, 1, bad.text); assert.match(bad.text, fault.says); assert.match(bad.text, /"312" is not of type "integer".*pages/);
  assert.equal(clean.code, 0, clean.text); assert.match(clean.text, /3 operations were asked with \d+ requests/);
});

test('T6-29 what was not really compared is no pass', () => {
  const scenario = label => ({ ScenarioFinished: { recorder: { label, checks: {} } } }), rate = accepted => ({ coverage: { accepted } });
  const report = more => ({ complete: true, stop_reason: 'completed', errors: [], failures: [], operations: { total: 2, tested: 2 }, valid_rates: { 'GET /a': rate(1) }, test_cases: { generated: 9 }, ...more }), events = [scenario('GET /a'), scenario('GET /b')];
  assert.deepEqual(judge(report(), events), { faults: [], notes: ['GET /b: no request was accepted, so its good answer was not compared'], last: '2 operations were asked with 9 requests' });
  for (const [says, more] of [[/accepted no request at all/, { valid_rates: {} }], [/stopped early \(interrupted\)/, { complete: false, stop_reason: 'interrupted' }], [/stopped early/, { operations: null }], [/could not ask everything: Network Error/, { errors: [{ title: 'Network Error' }] }],
    [/names no operation/, { operations: { total: 0, tested: 0 } }], [/only 1 of 2/, { operations: { total: 2, tested: 1 } }], [/without a detail/, { failures: [{ title: 'Response violates schema' }] }]]) assert.throws(() => judge(report(more), events), says);
});

test('T6-29 a break names those who use the operation, and gives the class its reason', async t => {
  const look = ask(t, [removed]), nobody = setIn({ users: [] });
  const [class_, told, left, unknown, allowed, stays] = await Promise.all([look('class'), look('description'), look('class', { now: nobody }), look('class', { before: nobody, now: nobody }),
    look('description', { now: setIn({ exceptions: [{ check: 'description', finding: 'property pages', reason: 'The school agreed' }] }) }), look('class', { now: setIn({ exceptions: [{ check: 'description', finding: 'property pages', reason: 'The school agreed' }] }) })]);
  assert.deepEqual([class_.code, class_.text.trim()], [1, 'breaks the reading list of the school: GET /api/books']);
  assert.equal(told.code, 1, told.text);
  assert.match(told.text, /fault: GET \/api\/books: removed the required property pages\. It breaks the reading list of the school/);
  assert.match(left.text, /the reading list of the school/, 'whoever left the list in the same change is still named');
  assert.deepEqual([unknown.code, /users who are not named/.test(unknown.text)], [1, true], unknown.text);
  assert.deepEqual([allowed.code, /note: allowed \(The school agreed\)/.test(allowed.text)], [0, true], allowed.text);
  assert.equal(stays.code, 1, 'an exception does not lower the class');
});

test('T6-29 a warning of the engine counts, a remark does not, and what cannot be compared is no "no"', async t => {
  const at = level => ask(t, [{ ...removed, level }])('class'), quiet = ask(t, []);
  const [warning, remark, same, away, promise, first, broken] = await Promise.all([at(2), at(1), quiet('class'), quiet('class', { now: gone('openapi.json') }), quiet('class', { now: gone('api.json') }),
    quiet('class', { before: folder => { gone('api.json')(folder); gone('openapi.json')(folder); }, now: folder => { for (const f of ['api.json', 'openapi.json']) fs.copyFileSync(path.join(__dirname, 'sample-app', 'clean', f), path.join(folder, f)); } }),
    quiet('class', { now: folder => fs.writeFileSync(path.join(folder, 'api.json'), '{') })]);
  assert.deepEqual([warning.code, remark.code, same.code, first.code, broken.code], [1, 0, 0, 0, 3]);
  for (const r of [away, promise]) assert.deepEqual([r.code, r.text.trim()], [1, 'breaks the reading list of the school, the desk in the library: the whole interface']);
  assert.match(broken.text, /api\.json cannot be read/);
});

test('T6-29 a description in several files is not compared half', () => {
  assert.equal(whole('{"$ref": "#/components/schemas/Book"}', 'a.json'), '{"$ref": "#/components/schemas/Book"}');
  for (const text of ['{"$ref": "./book.json#/Book"}', "$ref: 'https://example.invalid/book.yaml'", '$ref: book.yaml']) assert.throws(() => whole(text, 'a.json'), /takes a part from .*book/);
});

test('T6-29 api.json: what is missing or wrong is named with its field', t => {
  assert.match(read(tempFolder(t)).faults.join(), /api\.json is missing/);
  const good = JSON.parse(fs.readFileSync(path.join(__dirname, 'sample-app', 'clean', 'api.json'), 'utf8')), says = more => parse(JSON.stringify({ ...good, ...more })).faults.join();
  assert.equal(says({}), '');
  assert.equal(says({ users: [], service: undefined }), '');
  for (const [part, more] of [['description must', { description: '../openapi.json' }], ['users must', { users: [{ name: 'x', uses: ['/books'] }] }], ['users must', { users: undefined }], ['service must', { service: { run: ['x'], address: 'https://example.invalid' } }], ['"user" is an unknown field', { user: 1 }]]) assert.match(says(more), new RegExp(part));
});
