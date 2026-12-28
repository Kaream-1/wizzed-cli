'use strict';
// E3-05: only the controller integrates into the branch of an objective, after the final check and the review.
const test = require('node:test'), assert = require('assert');
const { branchProject, refusal, P, BRANCH, REF, PLAN } = require('./objective-branch-project.js');

const ONE = { 'src/export/one.txt': 'one\n' };

test('TE3-05 the controller merges a package that is checked and reviewed; a session cannot', async t => {
  const p = await branchProject(t), before = p.head(), commit = await p.finished(1, ONE);
  assert.equal(before, p.git('rev-parse', 'main'), 'the branch starts at the target branch');

  // The attempt of a session: each call that moves the branch, and nothing moved.
  for (const [name, ...words] of [['integrate', P(1), commit], ['takeOut', P(1), 'because'], ['refresh'], ['savePlan', {}, 'x'], ['beginning', P(1)], ['start']]) {
    const e = await p.as('s-9', at => refusal(() => require('../core/objective-branch.js')[name](at, 'obj-1', ...words)), process.ppid);
    assert.deepEqual([e.code, e.exitCode], ['NOT_THE_CONTROLLER', 3], name);
  }
  assert.equal(p.head(), before);

  const r = await p.integrate(P(1), commit);
  assert.equal(r.state, 'in');
  assert.equal(r.commit, p.head());
  assert.deepEqual(p.parents(p.head()), [before, commit]);
  assert.equal(p.show(BRANCH, 'src/export/one.txt'), 'one');
  assert.match(p.git('log', '-1', '--format=%s', BRANCH), /^Merge obj-1-p1 into obj-1$/);
  // Once more is no second merge, and another commit of it is refused.
  assert.equal((await p.integrate(P(1), commit)).commit, r.commit);
  assert.equal(p.head(), r.commit);
  assert.equal((await refusal(() => p.integrate(P(1), before))).code, 'ALREADY_INTEGRATED');
  // `wz state` does not take the commits of wz for unexplained ones.
  assert.deepEqual(p.kinds(await p.wz(null, 'state')), []);
});

test('TE3-05 without the final check, the review or a place in the plan nothing is merged', async t => {
  const p = await branchProject(t, { planned: x => { x.milestones[0].packages[2].touches = ['src/export/three.txt']; x.milestones[0].packages[3].needs = [P(1)]; } }), before = p.head();
  const no = async (code, n, commit) => { const e = await refusal(() => p.integrate(P(n), commit)); assert.equal(e.code, code, e.message); assert.equal(p.head(), before, code); return e; };

  await no('NOT_READY', 1, await p.finished(1, ONE, { final: false }));
  await no('NOT_READY', 1, await p.finished(1, { 'src/export/one.txt': 'BROKEN\n' }, { ready: false }));
  await no('REVIEW_MISSING', 1, await p.finished(1, ONE, { verdict: null }));
  await no('REVIEW_FAILED', 1, await p.finished(1, ONE, { verdict: 'fail' }));
  let later;
  await p.finished(1, ONE, { after: () => { later = p.commit({ 'src/export/one.txt': 'one more line\n' }); } });
  await no('NOT_READY', 1, later);
  assert.match((await no('OUTSIDE_PACKAGE', 3, await p.finished(3, { ...ONE, 'src/export/three.txt': '3\n' }))).message, /src\/export\/one\.txt$/);
  assert.match((await no('OUTSIDE_PACKAGE', 3, await p.finished(3, { 'src/export/three.txt': '3\n', [PLAN]: p.show(BRANCH, PLAN).replace('Title of', 'Name of') + '\n' }))).message, /plan\.json$/);
  await no('NO_PACKAGE', 9, before);
  await no('NO_COMMIT', 1, 'nothing');
  // Taking the plan out of the mandate takes the right away, also for a package that is finished.
  const good = await p.finished(1, ONE);
  // A need that is proven and not integrated: refused at the claim, and also if the work begins on that of the other package.
  await assert.rejects(p.finished(4, { 'src/export/four.txt': '4\n' }), /NEED_NOT_VERIFIED[^]*its work is not in/);
  p.git('checkout', '-q', 'main');
  assert.match((await no('NEED_NOT_INTEGRATED', 4, await p.finished(4, { 'src/export/four.txt': '4\n' }, { from: good }))).message, /it needs obj-1-p1/);
  p.decide(p.agreement, { decision: 'reject', reason: 'not now' });
  await no('OBJECTIVE_NOT_APPROVED', 1, good);
});

// R2-28: the general review alone is not enough for a change with a reason for a security pass.
for (const [name, level, text, why] of [['protected', 'protected', 'one\n', /the change is protected/], ['careful, and it touches sign-in', 'careful', 'password\n', /it touches sign-in/]]) {
  test(`TE3-05 a change that is ${name} comes in only with a good security pass`, async t => {
    const p = await branchProject(t, { profile: x => { x.classes[level] = ['src/export/one.txt']; }, agreed: c => { Object.assign(c.mandate, { maxClass: level, ...(level === 'protected' && { protectedPaths: ['src/export/**'] }) }); } });
    const before = p.head(), files = { 'src/export/one.txt': text };
    for (const [security, code, says] of [[null, 'SECURITY_MISSING', why], ['fail', 'SECURITY_FAILED', /the security pass of [0-9a-f]{12} says fail/]]) {
      const commit = await p.finished(1, files, { security }), e = await refusal(() => p.integrate(P(1), commit));
      assert.deepEqual([e.code, e.exitCode], [code, 3], e.message);
      assert.match(e.message, says);
      assert.equal(p.head(), before, 'nothing moved');
    }
    assert.equal((await p.integrate(P(1), await p.finished(1, files, { security: 'pass' }))).state, 'in');
  });
}

test('TE3-05 a session that moves the branch with Git stops the objective, and the unknown commits are shown', async t => {
  const p = await branchProject(t), first = await p.integrated(1, ONE), good = p.head(), second = await p.finished(2, { 'src/export/two.txt': 'two\n' });
  const stopped = async (pattern, commits) => {
    const now = p.git('for-each-ref', '--format=%(objectname)', REF), e = await refusal(() => p.integrate(P(2), second));
    assert.equal(e.code, 'OBJECTIVE_CHANGED'); assert.match(e.message, pattern); assert.deepEqual(e.data.commits.map(c => c.message), commits);
    assert.equal(p.git('for-each-ref', '--format=%(objectname)', REF), now, 'wz moves nothing');
    assert.equal((await p.look()).foreign.message + '. obj-1 stops here', e.message);
    p.git('update-ref', REF, good);
  };
  p.git('checkout', '-q', BRANCH); p.commit({ 'src/export/x.txt': 'x' }, 'Straight on the branch'); p.git('checkout', '-q', 'main');
  await stopped(/was changed by somebody else\. Not from wz: [0-9a-f]{12} Straight on the branch/, ['Straight on the branch']);
  p.git('update-ref', REF, second);
  await stopped(/Work on obj-1-p2/, ['Work on obj-1-p2']);
  p.git('update-ref', REF, first.tip);
  await stopped(/is no longer part of it/, []);
  p.git('update-ref', '-d', REF);
  await stopped(/is gone/, []);
  // Back where wz left it, the objective goes on.
  assert.equal((await p.integrate(P(2), second)).state, 'in');
  // Open in a folder, the branch would move under the feet of whoever works there.
  p.git('checkout', '-q', BRANCH);
  assert.equal((await refusal(() => p.takeOut(P(2), 'because'))).code, 'BRANCH_OPEN');
});

test('TE3-05 a branch of that name that wz did not make is left alone', async t => {
  const p = await branchProject(t, { start: false });
  assert.equal((await refusal(() => p.integrate(P(1), 'main'))).code, 'OBJECTIVE_NOT_STARTED');
  p.git('branch', BRANCH, 'main');
  assert.equal((await refusal(() => p.start())).code, 'OBJECTIVE_CHANGED');
  p.git('branch', '-D', BRANCH);
  p.git('symbolic-ref', REF, 'refs/heads/main');
  const main = p.git('rev-parse', 'main');
  assert.equal((await refusal(() => p.start())).code, 'OBJECTIVE_CHANGED');
  assert.equal(p.git('rev-parse', 'main'), main);
  p.git('symbolic-ref', '-d', REF);
  p.git('update-ref', `refs/remotes/origin/${BRANCH}`, main);
  assert.equal((await refusal(() => p.start())).code, 'OBJECTIVE_ELSEWHERE');
});
