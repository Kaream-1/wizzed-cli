'use strict';
// Spec 01, section 8: an exclusive lock per project. The second waits up to 10 seconds, then exit 5. A lock is removed only by its owner,
// or if its process no longer exists.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawn, spawnSync } = require('child_process');
const { root, tempFolder, environment } = require('./helpers.js');
const { device } = require('./budget-ledger.js');
const { withLock } = require('../core/files.js');

const lockFile = home => path.join(home, '.wizzed', 'state', 'locks', 'p.lock');
const plant = (home, pid, at) => { fs.mkdirSync(path.dirname(lockFile(home)), { recursive: true }); fs.writeFileSync(lockFile(home), JSON.stringify({ pid, id: '0123456789abcdef', at })); };
// Adds one to a number in a file many times; without the lock, additions are lost.
const adder = `const fs = require('fs'), { withLock } = require(${JSON.stringify(path.join(root, 'core', 'files.js'))}), file = process.argv[1];
(async () => { for (let i = 0; i < 25; i++) await withLock('p', async () => { const n = +fs.readFileSync(file, 'utf8'); await new Promise(r => setTimeout(r, 1)); fs.writeFileSync(file, String(n + 1)); }); })()
  .catch(e => { console.error(e.code, e.exitCode, e.message); process.exitCode = 1; });`;
const add = (home, file) => new Promise(resolve => {
  const child = spawn(process.execPath, ['-e', adder, file], { env: environment(home) }); let text = '';
  child.stderr.setEncoding('utf8').on('data', d => { text += d; }); child.on('close', code => resolve([code, text]));
});

describe('lock', { concurrency: 2 }, () => {
  test('lock: four processes lose nothing, also when they all find the lock of a dead one', async t => {
    const home = tempFolder(t), file = path.join(home, 'number'); fs.writeFileSync(file, '0');
    plant(home, spawnSync(process.execPath, ['-e', '']).pid);
    assert.deepEqual(await Promise.all(Array.from({ length: 4 }, () => add(home, file))), Array(4).fill([0, '']));
    assert.equal(fs.readFileSync(file, 'utf8'), '100');
    assert.deepEqual(fs.readdirSync(path.dirname(lockFile(home))), []);
  });
  test('lock: a dead lock that somebody else has replaced in the meantime is not removed', async t => {
    const home = tempFolder(t), file = path.join(home, 'number'), breaking = `${lockFile(home)}.0123456789abcdef`; fs.writeFileSync(file, '0');
    plant(home, spawnSync(process.execPath, ['-e', '']).pid);
    fs.writeFileSync(breaking, JSON.stringify({ pid: process.pid, id: 'breaking' })); // So the other process has seen the dead lock and waits here.
    const other = add(home, file), pause = () => new Promise(r => setTimeout(r, 1000)); await pause();
    const living = JSON.stringify({ pid: process.pid, id: 'living' }); fs.writeFileSync(lockFile(home), living);
    fs.unlinkSync(breaking); await pause();
    assert.deepEqual([fs.existsSync(lockFile(home)) && fs.readFileSync(lockFile(home), 'utf8'), fs.readFileSync(file, 'utf8')], [living, '0']);
    fs.unlinkSync(lockFile(home));
    assert.deepEqual([await other, fs.readFileSync(file, 'utf8')], [[0, ''], '25']);
  });
  test('lock: a dead lock whose process number belongs to another program by now is removed', async t => {
    const home = tempFolder(t), file = path.join(home, 'number'); fs.writeFileSync(file, '0');
    plant(home, process.pid, Date.now() - 86_400_000);
    assert.deepEqual([await add(home, file), fs.readFileSync(file, 'utf8')], [[0, ''], '25']);
    assert.deepEqual(fs.readdirSync(path.dirname(lockFile(home))), []);
  });
  test('lock: held by a living process: exit 5 after ten seconds, and the lock stays', async t => {
    const home = tempFolder(t), began = Date.now(); plant(home, process.pid, began);
    const [code, text] = await add(home, path.join(home, 'number'));
    assert.equal(code, 1); assert.match(text, new RegExp(`^LOCKED 5 .*process ${process.pid}`));
    assert.ok(Date.now() - began >= 10_000);
    assert.equal(JSON.parse(fs.readFileSync(lockFile(home), 'utf8')).pid, process.pid);
  });
});

test('lock: whoever was held up beyond its time looks once more before it gives up', async t => {
  const file = path.join(path.dirname(path.dirname(device(t).file)), 'locks', 'p.lock'), text = JSON.stringify({ pid: process.pid, id: 'living' });
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text);
  const got = withLock('p', () => 'done', 50); // It has seen the lock. Now the lock goes, and the time runs out before it can look again.
  fs.unlinkSync(file); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  assert.equal(await got, 'done');
  fs.writeFileSync(file, text);
  await assert.rejects(withLock('p', () => 'done', 50), { code: 'LOCKED', exitCode: 5 });
});
