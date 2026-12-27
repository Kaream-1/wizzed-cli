'use strict';
// R2-28: protected changes, and careful changes that touch sign-in, permissions, outside input, files, secrets or money, get a separate
// security pass. Ordinary changes do not.
const test = require('node:test'), assert = require('assert');
const { reasons } = require('../core/security-pass.js');
const { reviewable, answer, secure } = require('./review-project.js');

const diff = (path, ...lines) => ({ path, from: null, text: [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, '@@ -1,3 +1,3 @@ function near(password)', ' const session = 1;', ...lines].join('\n') });
const profile = { documents: [{ kinds: ['use'], components: ['a'], paths: ['docs/**'] }] };
// The answers were written down before the rule. What stands around a change is not part of it.
const TEN = [
  ['a changed rule of the project', 'protected', diff('AGENTS.md', '+Use short names.'), ['the change is protected']],
  ['a protected change without any such word', 'protected', diff('db/0007.txt', '+add column colour'), ['the change is protected']],
  ['a new password', 'careful', diff('src/user.x', '+  resetPassword(user)'), ['it touches sign-in']],
  ['a check of the role that is taken away', 'careful', diff('src/list.x', "-  if (user.role !== 'editor') return null;"), ['it touches permissions']],
  ['a value from a request that goes into a query', 'careful', diff('src/find.x', '+  rows = db.all("... " + REQUEST_BODY.name)'), ['it touches outside input']],
  ['a name of a file', 'careful', diff('src/save.x', '+  write(join(base, fileName))'), ['it touches files']],
  ['a token, and what it costs', 'careful', diff('src/pay.x', '+  const apiKey = 1, refundAmount = 2;'), ['it touches secrets', 'it touches money']],
  ['a colour, in a part that needs care', 'careful', diff('src/chart.x', '-  colour = "red"', '+  colour = "blue"'), []],
  ['a document that needs care', 'careful', diff('docs/use.md', '+Choose a new password for your files.'), []],
  ['the same new password, in an ordinary change', 'ordinary', diff('src/user.x', '+  resetPassword(user)'), []],
];
test('T2-28: ten changes with a known answer', async t => {
  assert.equal(TEN.length, 10);
  for (const [name, level, file, right] of TEN) await t.test(name, () => assert.deepEqual(reasons(level, [file], profile).map(r => r.rule), right));
});
test('T2-28: words count whole, and a list of dependencies is left to the scanner', () => {
  assert.deepEqual(reasons('careful', [diff('src/a.x', '+ author profile monkey requestor tokenizer')], profile), []);
  assert.deepEqual(reasons('careful', [diff('package-lock.json', '+ "node_modules/session-token"')], profile), []);
  assert.deepEqual(reasons('careful', [{ ...diff('src/b.x', '+ x'), from: 'src/login/b.x' }], profile), [{ rule: 'it touches sign-in', paths: ['src/b.x'] }]);
});

const careful = p => { p.classes.careful = ['src.txt']; };
test('T2-28: an ordinary change gets one session, and a careful one with a reason gets two records', async t => {
  await t.test('ordinary', async t => {
    const p = await reviewable(t, { files: { 'src.txt': 'password\n' } }), r = await p.review(answer());
    assert.deepEqual([r.exitCode, r.data.review.class, r.data.security, p.sessions().length, p.reviews().length], [0, 'ordinary', null, 1, 1]);
  });
  const p = await reviewable(t, { files: { 'src.txt': 'password\n' }, change: careful });
  await t.test('--packet says that this is only one of the two', async () => {
    const r = await p.packet();
    assert.deepEqual([r.data.security, r.warnings.filter(w => w.code === 'SECURITY_PASS').length], [[{ rule: 'it touches sign-in', paths: ['src.txt'] }], 1]);
  });
  await t.test('careful', async () => {
    const r = await p.review(answer()), records = p.reviews(), [, second] = p.sessions();
    assert.deepEqual([r.exitCode, p.sessions().length, records.map(x => x.kind).sort()], [0, 2, ['general', 'security']]);
    const record = records.find(x => x.kind === 'security');
    assert.deepEqual([record.verdict, record.security.reasons, record.security.refuter, record.commit], ['pass', [{ rule: 'it touches sign-in', paths: ['src.txt'] }], null, p.first]);
    assert.notEqual(...records.map(x => x.reviewer.session));
    // The pass gets the change and the reasons, and is not asked about the criteria or the documents.
    assert.ok(second.input.includes('it touches sign-in: src.txt') && second.input.includes('+password') && !second.input.includes('Answer each one') && !second.input.includes('## Documents of the changed parts'));
    assert.equal(second.words[second.words.indexOf('--tools') + 1].split(',').some(x => ['Edit', 'Write', 'Bash'].includes(x)), false);
  });
  await t.test('neither is made twice', async () => {
    const r = await p.review(answer());
    assert.deepEqual([r.data.again, r.data.security.kind, p.sessions().length], [true, 'security', 2]);
  });
});

test('T2-28: a pass that cannot run is never left out: exit 4, no decision, and only the pass is made again', async t => {
  const p = await reviewable(t, { files: { 'src.txt': 'password\n' }, change: careful });
  p.security(['no answer']);
  const r = await p.review(answer());
  assert.deepEqual([r.exitCode, p.codes(r), p.reviews().map(x => x.kind), p.sessions().length], [4, ['NO_VALID_ANSWER'], ['general'], 3]);
  const { data } = await p.wz(['review', '--page'], p.env);
  assert.deepEqual([data.noPass, data.advice.decision], [true, null]);
  assert.match(data.advice.text, /First: wz review/);
  assert.ok(data.warnings.some(w => w.grave && /security pass is missing: it touches sign-in/.test(w.text)));
  p.security([secure()]);
  const again = await p.review(answer());
  assert.deepEqual([again.exitCode, p.reviews().length, p.sessions().length], [0, 2, 4]);
  assert.equal((await p.wz(['review', '--page'], p.env)).data.noPass, false);
});
