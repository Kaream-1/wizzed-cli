'use strict';
// R4-62: a session that was cut off is gone on with, in its own conversation or with the reserve. The end is the same, and nothing is done twice.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');
const { acceptBans } = require('./fake-agent.js');
const { abilities, NONE } = require('./abilities.js');
const failure = require('../core/failure.js');

const PAUSES = [...failure.PAUSES.each];
test.before(() => { failure.PAUSES.each = [1]; });
test.after(() => { failure.PAUSES.each = PAUSES; });

const LIMIT = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } };
const says = text => ({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'a secret thought' }, { type: 'text', text }] } });
const after = (words, name) => words[words.indexOf(name) + 1], idOf = seen => after(seen.words, '--session-id');
// Commits one part and leaves another one in the middle of its change. The next session finishes that.
const work = (name, end) => [
  { files: { [`${name}/one.txt`]: '1\n' }, message: 'Part one', say: [says('I wrote part one'), { files: { [`${name}/two.txt`]: 'half' } }, ...end.say ?? []], ...end.more },
  { files: { [`${name}/two.txt`]: 'whole\n', [`${name}/three.txt`]: '3\n' }, message: 'Parts two and three' }];
const again = p => { for (const f of fs.readdirSync(path.join(p.agent.folder, 'seen'))) fs.rmSync(path.join(p.agent.folder, 'seen', f)); };

const CUTS = { limit: { say: [LIMIT], more: { crash: true } }, crash: { more: { crash: true } }, 'wz ended by force': { more: { end: true }, apart: true } };
test('T4-62 cut off by a limit, by a crash and with wz itself, with the ability and without: the same end, and nothing twice', async t => {
  const names = Object.keys(CUTS).flatMap((_, i) => [`with-${i}`, `without-${i}`]), p = await runProject(t, { packages: Object.fromEntries(names.map(n => [n, {}])), agent: { keeps: true } }), bans = [];
  for (const [i, [cut, end]] of Object.entries(CUTS).entries()) for (const able of [true, false]) await t.test(`${cut}, ${able ? 'goes on' : 'the reserve'}`, async () => {
    const name = `${able ? 'with' : 'without'}-${i}`, back = able ? () => {} : abilities(NONE);
    try {
      again(p); p.does(...work(name, end));
      if (end.apart) {
        await p.runApart(able ? {} : { TEST_ABILITIES: JSON.stringify(NONE) }, name);
        assert.ok(p.claimed(name), 'it ended without giving the package back');
        // One more ban, accepted in between.
        bans.push({ id: `new-${able}`, why: 'x', kind: 'command', words: ['npm', 'publish', String(able)] }); acceptBans(p.home, bans);
      }
      const r = p.ok(await p.run(name)).data, [first, second, ...more] = p.agent.seen('session'), entries = await p.entries(name), branch = p.git('for-each-ref', '--format=%(refname:short)', `refs/heads/wz/${name}`);
      assert.deepEqual([r.state, more.length, branch], ['finished', 0, r.branch], 'one branch');
      assert.deepEqual(p.git('log', '--reverse', '--format=%s', `main..${branch}`).split('\n'), ['Part one', 'Parts two and three'], 'nothing twice');
      assert.deepEqual(['one', 'two', 'three'].map(f => p.git('show', `${branch}:${name}/${f}.txt`)), ['1', 'whole', '3']);
      assert.deepEqual([p.pushes(branch), p.claimed(name), p.git('worktree', 'list').split('\n').filter(l => l.includes(`[${branch}]`)).length], [1, false, 1]);
      // The rights are the same, and the bans are those that count now.
      const without = w => after(w, '--tools') + after(w, '--permission-mode') + after(w, '--allowedTools');
      assert.equal(without(second.words), without(first.words));
      assert.notEqual(idOf(first), idOf(second), 'one number, one start');
      assert.ok(first.settings.permissions.deny.every(d => second.settings.permissions.deny.includes(d)));
      if (end.apart) assert.ok(second.settings.permissions.deny.some(d => d.includes(`npm publish ${able}`)) && !first.settings.permissions.deny.some(d => d.includes(`npm publish ${able}`)), 'the new ban holds');
      const started = entries.filter(e => e.action === 'session-start' && e.phase === 'intent' && e.result.step === 'build').map(e => e.result.goesOn ?? null), place = p.at('state', 'conversations', idOf(first));
      assert.ok(second.input.includes('Part one [reported; Git'), 'a new packet in both ways');
      if (able) {
        assert.deepEqual([after(second.words, '--resume'), second.words.includes('--fork-session'), started], [idOf(first), true, [null, idOf(first)]]);
        assert.match(second.input, /^You were cut off/); assert.equal(second.words.includes('--add-dir'), false);
      } else {
        assert.deepEqual([second.words.includes('--resume'), after(second.words, '--add-dir'), started], [false, place, [null, null]]);
        assert.match(second.input, /^A session before you was cut off[^\n]*proves nothing/);
        // It can be read: nothing below ~/ that is closed to a session holds it.
        const closed = second.settings.permissions.deny.filter(d => d.startsWith('Read(~/')).map(d => path.join(p.home, d.slice(7, -1).replace(/\/\*\*$/, '')));
        assert.ok(closed.length && !closed.some(c => place.startsWith(c)), closed.join(', '));
        const text = fs.readFileSync(path.join(place, 'conversation.md'), 'utf8');
        assert.match(text, /## The first request\n\nBuild the work package/); assert.match(text, /\[agent\] I wrote part one/); assert.doesNotMatch(text, /secret thought/);
      }
    } finally { back(); }
  });
});

test('T4-62 the agent no longer has the session: the reserve, without trying', async t => {
  const p = await runProject(t, { work: work('p-1', CUTS.crash) }), r = p.ok(await p.run()), [, second] = p.agent.seen('session');
  assert.deepEqual([r.data.state, second.words.includes('--resume'), fs.existsSync(path.join(p.agent.folder, 'refused'))], ['finished', false, false]);
  assert.match(second.input, /^A session before you was cut off/); assert.ok(!r.warnings.some(w => w.code === 'CANNOT_GO_ON'));
});

test('T4-62 an agent that says it can go on, and cannot: the reserve once, a note, and wz doctor says it', async t => {
  const p = await runProject(t, { work: work('p-1', CUTS.crash), agent: { keeps: true, deaf: true } }), r = p.ok(await p.run()), seen = p.agent.seen('session'), old = idOf(seen[0]), entries = await p.entries();
  assert.deepEqual([r.data.state, seen.length, fs.readFileSync(path.join(p.agent.folder, 'refused'), 'utf8')], ['finished', 2, old]);
  assert.match(seen[1].input, /^A session before you was cut off/);
  assert.deepEqual(entries.filter(e => e.key.startsWith('cannot-go-on@')).map(e => e.key), [`cannot-go-on@${old}`]);
  assert.equal(entries.filter(e => e.action === 'record' && e.key.startsWith(failure.FAILURE)).length, 1, 'only the crash counts as a failure');
  assert.ok(r.warnings.some(w => w.code === 'CANNOT_GO_ON'));
  const doctor = await p.wz(null, 'doctor', '--agents');
  assert.match(JSON.stringify(doctor.data.agents[0].reasons.goOn), /could not/);
});
