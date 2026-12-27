'use strict';
// R2-06: evidence counts only for its exact commit, and only if its writer held the claim when it was written. It stays valid after a release.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, node, SESSION } = require('./claimed-project.js');

test('T2-06 one changed byte: ready is gone. A release: ready stays', async t => {
  const p = await claimed(t, [node('unit', '')], { files: { 'src.txt': 'a' } });
  assert.deepEqual([(await p.final()).data.ready, (await p.status()).data.ready], [true, true]);
  await p.wz(['claim', 'p-1', '--release']);
  const after = await p.status({ WZ_SESSION: 'somebody else' });
  assert.deepEqual([after.exitCode, after.data.ready, after.data.packages], [0, true, ['p-1']]);
  p.commit({ 'src.txt': 'b' });
  const s = await p.status();
  assert.deepEqual([s.exitCode, s.data.ready, p.codes(s)], [4, false, ['CHECK_MISSING', 'CHECK_MISSING']]);
});

// The check itself changes the claim, as another session could do while it runs.
const during = change => `const fs = require('fs'), file = require('os').homedir() + '/.wizzed/state/claims/example-tool/p-1.json'; ${change}`;
const takeOver = `const c = JSON.parse(fs.readFileSync(file, 'utf8')); c.claimId = 'f'.repeat(32); c.session = 'two'; fs.writeFileSync(file, JSON.stringify(c));`;

test('T2-06 written after a takeover or a release: refused, and nothing is left', async t => {
  const p = await claimed(t, [node('unit', during(takeOver)), node('later', 'require("fs").writeFileSync(require("os").homedir() + "/ran", "")')]);
  const r = await p.final();
  assert.deepEqual([r.exitCode, p.codes(r), p.records()], [3, ['CLAIM_LOST'], []]);
  assert.match(r.errors[0].hint, /session two/);
  assert.equal(fs.existsSync(path.join(p.home, 'ran')), false, 'the rest does not run for nothing');
  assert.deepEqual(fs.readdirSync(path.join(p.home, '.wizzed', 'worktrees')), []);
  assert.equal((await p.status()).data.ready, false);

  const q = await claimed(t, [node('unit', during('fs.unlinkSync(file)'))]), free = await q.wz(['check']);
  assert.deepEqual([free.exitCode, q.codes(free), q.records()], [3, ['CLAIM_LOST'], []]);
});

test('T2-06 a record that was changed is an error and is not left out', async t => {
  const p = await claimed(t, [node('unit', 'process.exit(1)')]);
  await p.final(SESSION);
  const [file] = p.records();
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"failed"', '"passed"'));
  const s = await p.status();
  assert.deepEqual([s.exitCode, p.codes(s)], [2, ['DAMAGED_RECORD']]);
});
