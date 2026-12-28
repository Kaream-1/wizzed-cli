'use strict';
// R4-64 for a claim that holds for all devices: its new worktree is made ready too. If that fails, the claim stays and says so.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { makeDevices, NAME } = require('./devices.js');

const commands = code => [{ run: [process.execPath, '-e', code], cwd: '.', needs: [], timeoutSeconds: 60 }];

for (const [what, code, ready] of [['ready', 'require("fs").writeFileSync("part.log", "")', true], ['not ready', 'console.log("no such part"); process.exit(3)', false]]) test(`T4-64 the worktree of a claim for all devices is ${what}`, async t => {
  const { devices: [one] } = makeDevices(t, ['one'], { change: p => { p.prepare = commands(code); } });
  const r = await one.wz(['claim', NAME]);
  assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
  assert.equal(fs.existsSync(path.join(r.data.worktree, 'part.log')), ready);
  assert.deepEqual(r.warnings.filter(w => w.code === 'PREPARE_FAILED').map(w => /ended with 3/.test(w.message)), ready ? [] : [true]);
  assert.equal((await one.wz(['claim', NAME, '--status'])).data.claim.claimId, r.data.claim.claimId);
});
