'use strict';
// The helpers of the tests of `wz run`. A run works in the process of its test file, so one that is left over reaches into the next tests.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { fakeAgent } = require('./fake-agent.js');
const { runProject } = require('./run-project.js');

const rest = ms => new Promise(resolve => setTimeout(resolve, ms));

test('what the stand-in for an agent writes down can be read at every moment', async t => {
  const agent = fakeAgent(t), slow = path.join(agent.folder, 'slow.js');
  // Each file is empty for a while before its text is in it, as it is for a moment on a busy computer.
  fs.writeFileSync(slow, `const fs = require('fs'), write = fs.writeFileSync;
    fs.writeFileSync = (file, ...more) => { write(file, ''); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); write(file, ...more); };`);
  const child = spawn(process.execPath, ['-r', slow, path.join(agent.folder, 'agent.js'), '-p'], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  let ended = false;
  const end = new Promise((resolve, reject) => child.on('error', reject).on('close', code => { ended = true; resolve(code); }));
  child.stdin.end('/usage');
  try { while (!ended) { agent.seen(); await rest(10); } } finally { await end; }
  assert.deepEqual([await end, agent.seen().map(s => s.input)], [0, ['/usage']]);
});

test('a test that fails while a run works leaves no run behind', async t => {
  // Stands for the test that fails: what it wants done at its end is done here.
  const after = [], failed = { passed: false, diagnostic() {}, after: work => after.push(work) };
  const p = await runProject(failed, { work: [{ files: { 'p-1/half.txt': 'half\n' }, keep: true, stay: true }] });
  let left = true;
  const running = p.run().finally(() => { left = false; });
  try {
    for (const last = Date.now() + 60_000; !p.agent.seen('session').length; await rest(100)) if (Date.now() > last) throw new Error('no session began');
    await after.shift()();
    assert.equal(left, false, 'the run has ended before the folders go and before the next test begins');
  } finally {
    while (left) { process.emit('SIGINT'); await rest(200); }
    await running;
    for (const work of after) await work();
  }
});
