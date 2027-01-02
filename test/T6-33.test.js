'use strict';
// R6-33: the running product in two steps. Step 1 only observes, step 2 attacks with two accounts. The report says which step ran and what nobody tested.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { looks } = require('./changed-project.js');
const { copies, TARGET, ATTACKS, SECURITY, FOUND, FIRST, SECOND, write, attacked, several } = require('./attacked-app.js');
const { parse } = require('../packs/security/settings.js');

test('T6-33 the clean application is quiet in both steps, and the report names both and what was not tested', async t => {
  const r = await looks(t, 'security')([], 'running', attacked);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /step 1, observing: 2 pages/); assert.match(r.text, /step 2, attacking the test copy: 3 accounts/); assert.match(r.text, /note: Not tested in any case: steps in the wrong order/);
});

test('T6-33 each planted weakness is found when it stands alone', async t => {
  assert.deepEqual([FIRST.length, SECOND.length], [5, 9]);
  const look = copies(t, attacked);
  await several(FOUND, async f => {
    const r = await look([f.id]);
    assert.equal(r.code, 1, `${f.id}: ${r.text}`); assert.match(r.text, f.says, f.id);
  });
});

test('T6-33 what the component told another pack is enough to observe it, and without anything the report says that nobody looked', async t => {
  const look = looks(t, 'security'), gone = names => folder => { for (const n of names) fs.rmSync(path.join(folder, n)); };
  const [known, silent] = await Promise.all([look([], 'running'), look([], 'running', { before: gone(['seo.json', 'interface.json']) })]);
  assert.equal(known.code, 0, known.text); assert.match(known.text, /step 1, observing: 2 pages/);
  assert.equal(silent.code, 0, silent.text); assert.match(silent.text, /nobody looked at the running product/); assert.match(silent.text, /step 1 and step 2 did not run/);
});

test('T6-33 a refusal counts only if the right account gets through, and an account that cannot sign in stops the attack', async t => {
  const look = looks(t, 'security'), with_ = more => ({ before: folder => { write('target.json', TARGET)(folder); write('security.json', { ...SECURITY, attacks: { ...ATTACKS, ...more } })(folder); } });
  const [broken, stranger] = await Promise.all([look([], 'running', with_({ own: [{ request: 'GET /my/loans/99', account: 'reader-one' }] })), look([], 'running', with_({ accounts: ['reader-one', 'reader-two', 'desk-one', 'nobody'] }))]);
  assert.equal(broken.code, 1, broken.text); assert.match(broken.text, /GET \/my\/loans\/99: could not be tested, because reader-one gets 404 too/);
  assert.equal(stranger.code, 3, stranger.text); assert.match(stranger.text, /nobody could not sign in \(401\)/);
});

test('T6-33 security.json: what describes the product and the attacks is tried', () => {
  const faults = more => parse(JSON.stringify({ ...SECURITY, ...more })).faults.join('\n');
  assert.equal(faults({ attacks: ATTACKS }), '');
  for (const running of [{ site: { run: ['node', 'x'] } }, { site: { address: 'https://a.example/x' } }, { site: SECURITY.running.site, pages: ['https://a.example/'] }, { site: SECURITY.running.site, pages: ['//a.example/'] }, {}]) assert.match(faults({ running }), /running must be/, JSON.stringify(running));
  for (const more of [{ accounts: ['one'] }, { accounts: ['a', 'a'] }, { own: [{ request: 'GET /x', account: 'stranger' }] }, { own: [{ request: 'GET https://a.example/', account: 'reader-one' }] }, { own: [], only: [] }, { inputs: ['POST /x?{input}'] }, { inputs: ['GET /x'] }, { signIn: { request: 'POST /x', send: { name: '{account}' } } }, { more: 1 }]) assert.match(faults({ attacks: { ...ATTACKS, ...more } }), /attacks must be/, JSON.stringify(more));
});
