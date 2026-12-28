'use strict';
// R1-11: of many simultaneous claims, exactly one wins. 100 races between two real devices through a real Git host, so it needs a second
// device (real-devices.js). claim-race.test.js tests the same against a repository on this computer, everywhere.
// WZ_RACES sets how many races, WZ_LANES how many of them run side by side: each has a package of its own.
const test = require('node:test'), assert = require('assert');
const { skip, realDevices } = require('./real-devices.js');

const RACES = +(process.env.WZ_RACES ?? 100), LANES = +(process.env.WZ_LANES ?? 4);

// A device that is always a little slower would lose every race, and then nothing is close. So the faster one waits, and after each race
// a little more or less: the races move to the point where either can win.
const STEP = 400;

test(`T1-11 ${RACES} races between two devices through a Git host: exactly one wins each, and the other knows who`, { skip }, async t => {
  const { project, devices: [a, b, ...more], there } = realDevices(t), racers = [a, b, ...more], open = Array.from({ length: RACES }, (_, i) => `p-${i}`), all = [];
  // The first claim of a device prepares its store: that is not a race. The second one shows how fast it is.
  const speed = []; for (const round of ['first', 'second']) speed.push(await Promise.all(racers.map(d => d.claim({ project, package: `${round}-${d.name}` }))));
  let lead = speed[1][1].ms - speed[1][0].ms; // So long b gets as a start, or a if it is below 0.
  const from = Date.now(), leads = [];
  await Promise.all(Array.from({ length: LANES }, async () => {
    for (let name; (name = open.shift());) {
      const now = lead; leads.push(now);
      const race = await Promise.all(racers.map((d, i) => d.claim({ project, package: name }, i === 0 ? Math.max(0, now) : i === 1 ? Math.max(0, -now) : 0)));
      all.push(race); lead += race[0].result === 'won' ? STEP : -STEP;
    }
  }));
  const seconds = Math.round((Date.now() - from) / 1000), count = {}, times = all.flat().map(r => r.ms).sort((x, y) => x - y), held = there();
  for (const r of all.flat()) count[`${r.name} ${r.result}`] = (count[`${r.name} ${r.result}`] ?? 0) + 1;
  t.diagnostic(`${JSON.stringify(count)}; ${seconds} s with ${LANES} side by side; start for ${b.name} between ${Math.min(...leads)} and ${Math.max(...leads)} ms; one claim: middle ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms`);
  for (const race of all) {
    assert.deepEqual(race.map(r => r.result).sort(), [...racers.slice(1).map(() => 'HELD'), 'won'], JSON.stringify(race));
    const won = race.find(r => r.result === 'won'), lost = race.filter(r => r !== won), name = Object.keys(held).find(n => held[n].claimId === won.claimId);
    assert.ok(name, `the host does not hold the claim of ${won.name}`); assert.equal(held[name].device, won.name);
    for (const l of lost) assert.match(l.message, new RegExp(`\\b${won.name}\\b`));
  }
  if (RACES >= 20) for (const d of [a, b]) assert.ok(all.filter(r => r.find(x => x.name === d.name).result === 'won').length >= RACES / 10, `${d.name} hardly ever won, so the races were not close`);
});

test('T1-11 a device that decided before the other one won overwrites nothing: a claim, and a takeover', { skip }, async t => {
  const { project, devices: [a, b], ref, refs } = realDevices(t), which = { project, package: 'late' }, now = () => refs(ref('late')).get(ref('late'));
  assert.equal((await a.claim(which)).result, 'won'); const old = now(); assert.ok(old);
  assert.equal((await b.claim(which)).result, 'HELD'); assert.equal(now(), old);
  assert.equal((await b.claim({ ...which, over: { sha: old } })).result, 'won'); const taken = now(); assert.notEqual(taken, old);
  assert.equal((await a.claim({ ...which, over: { sha: old } })).result, 'HELD'); assert.equal(now(), taken);
});
