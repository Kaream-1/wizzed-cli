'use strict';
// Of many simultaneous claims, exactly one wins: against a repository on this computer. R1-11 asks for 100 races between two devices
// through GitHub, so this file does not have its number. WZ_RACES and WZ_DEVICES set how many races and devices.
const test = require('node:test'), assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const { environment, git } = require('./helpers.js');
const { NAME, makeDevices } = require('./devices.js');

const RACES = +(process.env.WZ_RACES ?? 8), DEVICES = +(process.env.WZ_DEVICES ?? 3);

// Each device is one process that waits for a line, so that the start of Node is not part of the race.
const startRacers = (t, devices) => devices.map(d => {
  const child = spawn(process.execPath, [path.join(__dirname, 'race-device.js'), d.name], { env: environment(d.home), stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => child.kill());
  const lines = require('readline').createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  return { name: d.name, async claim(which) { child.stdin.write(JSON.stringify(which) + '\n'); return { name: d.name, ...JSON.parse((await lines.next()).value) }; } };
});

// Pushes at the same instant are refused by Git itself. Only the lease stops a push that comes after the winner's and was decided before it.
test('a device that looked before another one won overwrites nothing: a claim, and a takeover', async t => {
  const { devices, bare } = makeDevices(t, ['a', 'b', 'c']), [a, b, c] = startRacers(t, devices), which = { project: 'example-tool', package: 'late' };
  const ref = 'refs/heads/claims/example-tool/late', now = () => git(bare('coordination.git'), 'rev-parse', ref).trim();
  assert.equal((await a.claim(which)).result, 'won');
  const old = now();
  assert.equal((await b.claim(which)).result, 'HELD'); assert.equal(now(), old);
  const over = { sha: old };
  assert.equal((await b.claim({ ...which, over })).result, 'won');
  const taken = now(); assert.notEqual(taken, old);
  assert.equal((await c.claim({ ...which, over })).result, 'HELD'); assert.equal(now(), taken);
});

test(`${RACES} races between ${DEVICES} devices: one winner each, and the others know who`, async t => {
  const { devices, bare } = makeDevices(t, Array.from({ length: DEVICES }, (_, i) => `d${i}`)), times = [], wins = new Map();
  const racers = startRacers(t, devices);
  for (let i = 0; i < RACES; i++) {
    const name = `race-${i}`, all = await Promise.all(racers.map(r => r.claim({ project: 'example-tool', package: name }))), won = all.filter(a => a.result === 'won');
    assert.deepEqual(all.map(a => a.result).sort(), [...Array(DEVICES - 1).fill('HELD'), 'won'], `race ${i}: ${JSON.stringify(all)}`);
    assert.equal(JSON.parse(git(bare('coordination.git'), 'show', `refs/heads/claims/example-tool/${name}:claim.json`)).claimId, won[0].claimId);
    times.push(...all.map(a => a.ms)); wins.set(won[0].name, (wins.get(won[0].name) ?? 0) + 1);
  }
  times.sort((a, b) => a - b);
  t.diagnostic(`wins: ${JSON.stringify(Object.fromEntries(wins))}; one claim: middle ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms`);
});

test('two devices with the whole command: one gets a worktree, the other hears who holds the package', async t => {
  const { devices, there } = makeDevices(t, ['a', 'b']), all = await Promise.all(devices.map(d => d.wz(['claim', NAME])));
  assert.deepEqual(all.map(r => r.exitCode).sort(), [0, 3]);
  const [won, lost] = all[0].exitCode ? [all[1], all[0]] : all;
  assert.deepEqual(lost.codes, ['HELD']); assert.equal(there().claimId, won.data.claim.claimId); assert.equal(lost.data.claim.claimId, won.data.claim.claimId);
});
