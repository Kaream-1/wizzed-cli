'use strict';
// R6-22: an attack needs a valid target.json with "attack-test", on the target branch, and goes only against a test copy. Each refusal ends with 3, before the first request.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), http = require('http'), path = require('path');
const { looks } = require('./changed-project.js');
const { parse, refusal, offLimits } = require('../packs/security/permission.js');
const pack = require('../packs/security/pack.json');

const TARGET = { schemaVersion: 1, target: '.', owner: 'the library', whyAllowed: 'own product', actions: ['observe', 'attack-test'], environment: 'test copy', approvedBy: 'owner' };
const ATTACKS = { signIn: { request: 'POST /sign-in', send: { name: '{account}', password: '{password}' } }, accounts: ['reader-one', 'reader-two'], own: [{ request: 'GET /my/loans/1', account: 'reader-one' }] };
const HERE = { site: { run: ['node', 'server.js', '{port}'] }, pages: ['/en/'] };
const put = files => folder => { for (const [name, value] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), typeof value === 'string' ? value : JSON.stringify(value)); };
const described = (running, attacks = ATTACKS) => ({ schemaVersion: 1, running, attacks });
// Writes down that it was started: a refusal comes before the product runs.
const NOTES = { site: { run: ['node', '-e', "require('fs').writeFileSync('started', '')", '{port}'] } };

test('T6-22 a production address and an address without permission end with 3, and nobody is asked', async t => {
  const look = looks(t, 'security'), asked = [], server = http.createServer((q, r) => { asked.push(q.url); r.end('x'); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const own = `http://127.0.0.1:${server.address().port}`, seo = folder => { const file = path.join(folder, 'seo.json'), s = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(file, JSON.stringify({ ...s, address: own })); };
  for (const [says, files, more = () => {}] of [
    [/is the public address of this product/, { 'target.json': { ...TARGET, target: own }, 'security.json': described({ site: { address: own } }) }, seo],
    [/there is no target\.json on the target branch/, { 'security.json': described({ site: { address: own } }) }],
    [/target\.json speaks of the copy that wz starts here, and not of/, { 'target.json': TARGET, 'security.json': described({ site: { address: own } }) }],
    [/only against a copy that wz starts itself/, { 'target.json': { ...TARGET, target: own }, 'security.json': described({ site: { address: own } }) }],
    [/only against a copy that wz starts itself/, { 'target.json': TARGET, 'security.json': described({ site: { ...NOTES.site, address: own } }) }],
  ]) {
    const r = await look([], 'running', { before: folder => { put(files)(folder); more(folder); } });
    assert.equal(r.code, 3, r.text); assert.match(r.text, says);
  }
  assert.deepEqual(asked, []);
});

test('T6-22 a permission counts only from the target branch: what the change itself writes allows nothing', async t => {
  let place; const look = looks(t, 'security'), now = folder => { place = folder; put({ 'target.json': TARGET, 'security.json': described(NOTES) })(folder); };
  const r = await look([], 'running', { now });
  assert.equal(r.code, 3, r.text); assert.match(r.text, /nobody allowed "attack-test".*on the target branch/); assert.ok(!fs.existsSync(path.join(place, 'started')));
  const mild = await look([], 'running', { before: put({ 'target.json': { ...TARGET, actions: ['observe'] } }), now });
  assert.equal(mild.code, 3, mild.text); assert.match(mild.text, /does not allow "attack-test"/);
  const broken = await look([], 'running', { now: put({ 'target.json': { ...TARGET, environment: 'production' } }) });
  assert.equal(broken.code, 3, broken.text); assert.match(broken.text, /environment/);
});

test('T6-22 to change target.json is a protected change', () => assert.deepEqual(pack.riskRules, [{ when: ['target.json'], class: 'protected' }]));

test('T6-22 R6-33 an address on the internet needs a permission to be observed too, one of this computer does not', () => {
  const at = 'https://shelf.example', seen = { ...TARGET, target: at, actions: ['observe'], environment: 'observe-only' };
  assert.match(refusal(null, 'observe', at), /nobody allowed "observe"/); assert.equal(refusal(seen, 'observe', at), null);
  assert.match(refusal(seen, 'observe', 'https://other.example'), /and not of/); assert.match(refusal(seen, 'attack-test', at), /does not allow/);
  assert.deepEqual([refusal(null, 'observe', '.'), refusal(null, 'observe', 'http://localhost:3000')], [null, null]);
  for (const other of ['https://SHELF.example.', 'http://shelf.example']) assert.match(refusal({ ...TARGET, target: other }, 'attack-test', other, [at]), /public address/, other);
});

test('T6-22 target.json: owner, reason, environment and approval are needed, and an attack only on a test copy', () => {
  const says = more => { try { parse(JSON.stringify({ ...TARGET, ...more })); return ''; } catch (e) { return e.errors.map(x => x.message).join('\n'); } };
  assert.equal(says({ identity: 'shelf', offLimits: ['/pay/'], account: 'reader-one', storage: 'outside', deleteAfter: '2027-03-31' }), '');
  for (const [more, word] of [[{ owner: ' ' }, /owner/], [{ owner: undefined }, /owner/], [{ whyAllowed: 'because' }, /whyAllowed/], [{ approvedBy: 'an agent' }, /approvedBy/], [{ environment: 'trial' }, /attack-test/], [{ actions: ['destroy'] }, /actions/], [{ target: 'https://a.example/path' }, /target/], [{ target: 'https://a:b@c.example' }, /target/], [{ password: 'x' }, /password/]]) assert.match(says(more), word, JSON.stringify(more));
});

test('T6-22 what is off limits is never asked, however it is spelled', () => {
  const closed = offLimits({ ...TARGET, offLimits: ['/pay/', '/admin'] });
  for (const at of ['/pay', '/pay/now', '/PAY/x', '/%70ay/x', '//pay/x', '/admin?x=1']) assert.ok(closed(at), at);
  for (const at of ['/', '/payment', '/en/?next=/pay/']) assert.ok(!closed(at), at);
});
