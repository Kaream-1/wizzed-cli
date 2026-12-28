'use strict';
// For TE2-01: ends `wz run` by force at points of its journal, and lets the next run go on. The points stand in two files, so that they can
// run side by side and each project stays small.
const assert = require('assert');
const { runProject } = require('./run-project.js');

// The entries of one whole run: the session, the final check, the review with its record, the handoff. "3" ends wz right after the third one, "-4" right before the fourth, when its action has already happened.
const WAY = ['claim intent', 'claim result', 'worktree intent', 'worktree result', 'record note', 'session-start intent', 'session-start result', 'activity note', 'push intent', 'push result', 'check intent', 'check result', 'session-start intent', 'session-start result', 'record intent', 'record result', 'record intent', 'record result', 'release intent', 'release result'];

async function cutOff(t, POINTS) {
  const names = POINTS.map((_, i) => `p-${i}`), p = await runProject(t, { packages: Object.fromEntries(names.map(n => [n, {}])), work: [{ own: true }] });
  for (const [i, point] of POINTS.entries()) {
    const name = names[i];
    await t.test(point > 0 ? `after "${WAY[point - 1]}"` : `before "${WAY[-point - 1]}"`, async () => {
      const sessions = p.agent.seen('session').length, reviews = p.agent.seen('review').length;
      await p.runApart({ TEST_END_AT: String(point) }, name);
      const cut = (await p.entries(name)).map(e => `${e.action} ${e.phase}`);
      assert.deepEqual(cut, WAY.slice(0, point > 0 ? point : -point - 1));
      const r = await p.run(name);
      if (point === -20) assert.deepEqual([r.exitCode, r.errors[0].code], [3, 'FINISHED'], 'only the note about the release was missing');
      else assert.deepEqual([r.exitCode, r.data.state], [0, 'finished'], JSON.stringify(r.errors));
      const [branch, ...more] = p.git('for-each-ref', '--format=%(refname:short)', `refs/heads/wz/${name}`).split('\n');
      assert.deepEqual([more, p.pushes(branch), p.git('rev-list', '--count', `main..${branch}`), p.claimed(name)], [[], 1, '1', false], 'one branch, one push, one commit, no claim');
      assert.equal(p.remoteHead(branch), p.git('rev-parse', branch));
      assert.equal(p.git('worktree', 'list').split('\n').filter(l => l.includes(`[${branch}]`)).length, 1);
      // Only the session whose end nobody noted is followed by another one. The same holds for the one that reviews.
      assert.equal(p.agent.seen('session').length - sessions, point === -7 ? 2 : 1);
      assert.equal(p.agent.seen('review').length - reviews, point === -14 ? 2 : 1);
      // Whatever began has a result, or is named as something that only had to run again.
      const open = (await p.wz(null, 'state')).data.differences.filter(d => d.package === name);
      assert.ok(open.every(d => d.kind === 'open_intent' && d.clear), JSON.stringify(open));
    });
  }
  assert.equal(p.remoteBranches().length, POINTS.length);
}
module.exports = { cutOff };
