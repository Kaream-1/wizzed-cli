'use strict';
// Spec 01, section 8: what a wz left behind is recognised also if the system gave its process number to another program (R4-28, R2-03).
const { test } = require('node:test'), assert = require('assert');
const { spawn, spawnSync } = require('child_process');
const { once } = require('events');
const { areRunning, isRunning } = require('../core/running.js');

const DAY = 86_400_000;

test('running: a number counts only for the program that already ran at that time', async t => {
  const child = spawn(process.execPath, ['-e', 'console.log(1); setInterval(() => {}, 1000)'], { stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => child.kill()); await once(child.stdout, 'data');
  const dead = spawnSync(process.execPath, ['-e', '']).pid, now = Date.now();
  const list = [
    [child.pid, now, true], [child.pid, new Date(now).toISOString(), true], [child.pid, now - DAY, false], [child.pid, new Date(now - DAY).toISOString(), false],
    [process.pid, now, true], [process.pid, now - DAY, false],
    // Without a time only the number counts, as before.
    [child.pid, undefined, true], [process.pid, null, true], [child.pid, 'no date', true],
  ];
  assert.deepEqual(await areRunning(list.map(([pid, at]) => ({ pid, at }))), list.map(l => l[2]));
  assert.deepEqual(await areRunning([]), []);
  assert.equal(await isRunning(child.pid, now), true); assert.equal(await isRunning(child.pid, now - DAY), false);
  // On Windows the question takes long enough for a program to end in the meantime. Elsewhere the answer is there at once.
  const asked = isRunning(child.pid, now); child.kill(); await once(child, 'exit');
  if (process.platform === 'win32') assert.equal(await asked, false);
  assert.equal(await isRunning(child.pid, now), false);
  assert.equal(await isRunning(dead, now - DAY), false);
});

test('running: a program whose start nobody can tell counts as running', { skip: process.platform !== 'win32' && 'only Windows needs a helper for this' }, async t => {
  const child = spawn(process.execPath, ['-e', 'console.log(1); setInterval(() => {}, 1000)'], { stdio: ['ignore', 'pipe', 'ignore'] }), before = process.env.SystemRoot;
  t.after(() => { process.env.SystemRoot = before; child.kill(); }); await once(child.stdout, 'data');
  process.env.SystemRoot = 'C:\\no such folder';
  assert.equal(await isRunning(child.pid, Date.now() - DAY), true);
});
