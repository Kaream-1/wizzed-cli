'use strict';
// R1-12 and R1-13 with real devices, a real Git host and real time: this test waits 30 minutes. T1-12 and claim-takeover.test.js test the
// same on one computer, where a clock is moved instead. `wz handoff` comes with WP4.05.
const test = require('node:test'), assert = require('assert');
const { skip, withProject, is } = require('./real-devices.js');

const HOUR = 3600, MINUTE = 60_000, change = p => { p.checks = [{ id: 'unit', purpose: 'behaves', run: ['node', '-e', '0'], cwd: '.', when: ['**'], needs: [], stage: 'fast', timeoutSeconds: 60 }]; p.needs = {}; delete p.impact; };
const until = moment => new Promise(r => setTimeout(r, Math.max(0, moment - Date.now())));

test('T1-12 and T1-13 a takeover after 30 real minutes, in both directions, with clocks that are 4 hours apart', { skip }, async t => {
  const { devices: [a, b], name, refs, there } = await withProject(t, change);
  const way = async (holder, taker) => {
    const p = name(`gone-${holder.name}`), q = name(`alive-${holder.name}`), past = { TEST_CLOCK: -2 * HOUR }, ahead = { TEST_CLOCK: 2 * HOUR };
    const git = async (d, at, ...words) => { const r = await d.ask({ git: words, at }); assert.equal(r.exitCode, 0, r.stderr); return r.stdout.trim(); };
    const commit = async (d, at, file) => { await d.ask({ write: `${at}/${file}`, text: 'one\n' }); await git(d, at, 'add', '-A'); await git(d, at, 'commit', '-qm', file); return git(d, at, 'rev-parse', 'HEAD'); };
    const take = n => taker.wz(['claim', n, '--takeover'], ahead), left = r => is(r, 4, 'TAKEOVER_WAIT').data.secondsLeft;

    const first = is(await holder.wz(['claim', p], past), 0).data, old = first.claim;
    is(await holder.wz(['claim', q], past), 0);
    const pushed = await commit(holder, first.worktree, 'pushed.txt');
    await git(holder, first.worktree, 'push', '-q', 'origin', old.branch);
    await commit(holder, first.worktree, 'kept.txt');
    assert.ok(left(await take(p)) >= 1799); const seen = Date.now();
    assert.ok(left(await take(q)) >= 1799);

    // The holder of the other package shows itself after 10 minutes: its watch begins again.
    await until(seen + 10 * MINUTE);
    is(await holder.wz(['claim', q, '--renew'], past), 0); assert.ok(left(await take(q)) >= 1799);
    await until(seen + 28 * MINUTE);
    const late = left(await take(p)); assert.ok(late > 0 && late < 130, `${late} seconds left`);
    await until(Date.now() + late * 1000 + 1000);
    const taken = is(await take(p), 0).data, minutes = (Date.now() - seen) / MINUTE; assert.ok(minutes >= 30, `${minutes}`);
    assert.equal(taken.claim.takenOverFrom, old.claimId); assert.equal(await git(taker, taken.worktree, 'rev-parse', 'HEAD'), pushed);
    const waits = left(await take(q)); assert.ok(waits > 8 * 60 && waits < 11 * 60, `${waits} seconds left for the renewed one`);

    // The old holder wakes up. Nothing that it does reaches the package.
    is(await holder.wz(['check'], past, first.worktree), 3, 'CLAIM_LOST');
    is(await holder.wz(['claim', p, '--renew'], past), 3, 'NOT_HELD'); is(await holder.wz(['claim', p], past), 3, 'HELD');
    assert.ok((await holder.ask({ exists: `${first.worktree}/kept.txt` })).there);
    await git(holder, first.worktree, 'push', '-q', 'origin', old.branch);
    assert.deepEqual([...refs(`refs/heads/wz/${p}/*`).keys()], [`refs/heads/${old.branch}`]);
    assert.equal(await git(taker, taken.worktree, 'rev-parse', 'HEAD'), pushed); assert.equal(there()[p].claimId, taken.claim.claimId);
    is(await taker.wz(['check'], ahead, taken.worktree), 0);
    t.diagnostic(`${taker.name} took over from ${holder.name} after ${minutes.toFixed(1)} minutes`);
  };
  await Promise.all([way(a, b), way(b, a)]);
});
