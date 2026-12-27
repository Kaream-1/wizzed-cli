'use strict';
// R1-12: a claim can be taken over only after the taker has watched it stay unchanged for 30 minutes by its own clock.
const test = require('node:test'), assert = require('assert');
const { NAME, makeDevices } = require('./devices.js');

const HOUR = 3600;

test('T1-12 a clock that is 2 hours wrong gains nothing, on either side', async t => {
  const { devices: [a, b], there } = makeDevices(t, ['a', 'b']);
  // The holder lives two hours in the past: its claim looks old from the first moment.
  const first = await a.wz(['claim', NAME], { TEST_CLOCK: -2 * HOUR });
  assert.equal(first.exitCode, 0, JSON.stringify(first.errors));
  const waits = async (env, least, most) => {
    const r = await b.wz(['claim', NAME, '--takeover'], env), left = r.errors.length && r.data.secondsLeft;
    assert.equal(r.exitCode, 4); assert.deepEqual(r.codes, ['TAKEOVER_WAIT']);
    assert.ok(left > least && left <= most, `${JSON.stringify(env)}: ${left} seconds left`);
    assert.equal(there().claimId, first.data.claim.claimId);
  };
  await waits({}, 1799, 1800);
  // The clock of the taker jumps, forwards and backwards. Only the seconds that really went by count: 100 each time, and those of the test itself.
  await waits({ TEST_CLOCK: 2 * HOUR, TEST_LATER: 100 }, 1100, 1700);
  await waits({ TEST_CLOCK: -2 * HOUR, TEST_LATER: 200 }, 1000, 1600);
  await waits({ TEST_LATER: 1000 }, 200, 800);
  // After a new start of the computer its running clock begins again: nobody knows how long it was off, so the watch begins again.
  const again = -100_000;
  await waits({ TEST_LATER: again }, 1799, 1800);
  await waits({ TEST_LATER: again + 100 }, 1100, 1700);

  // The holder shows itself, and the watch begins again.
  assert.equal((await a.wz(['claim', NAME, '--renew'], { TEST_CLOCK: -2 * HOUR })).data.claim.renewal, 1);
  await waits({ TEST_LATER: again + 1900 }, 1799, 1800);
  const taken = await b.wz(['claim', NAME, '--takeover'], { TEST_LATER: again + 1900 + 1801, TEST_CLOCK: -2 * HOUR });
  assert.equal(taken.exitCode, 0, JSON.stringify(taken.errors));
  assert.equal(there().claimId, taken.data.claim.claimId); assert.equal(there().takenOverFrom, first.data.claim.claimId);
});
