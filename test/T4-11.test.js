'use strict';
// R4-11: a stop request of the owner always works, in three ways: a file, Ctrl+C or `wz run --stop`. The work is saved, and the next run goes on.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');
const { codes, counted } = require('./failures.js');
const failure = require('../core/failure.js');

const until = async what => { for (const last = Date.now() + 60_000; !await what(); await new Promise(r => setTimeout(r, 100))) if (Date.now() > last) throw new Error('it did not happen'); };
const WAYS = {
  'a file for every project': p => { const f = p.at('stop'); fs.writeFileSync(f, ''); return f; },
  'a file for this project': p => { const f = p.at('state', 'stop', 'example-tool'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); return f; },
  'Ctrl+C': () => { process.emit('SIGINT'); },
  'wz run --stop': async p => { assert.equal(p.ok(await p.wz(null, 'run', '--stop')).data.package, 'p-1'); },
};

for (const [name, ask] of Object.entries(WAYS)) test(`T4-11 ${name}, while a session works`, async t => {
  const p = await runProject(t, { work: [{ files: { 'p-1/half.txt': 'half\n' }, keep: true, stay: true }, { own: true }] }), running = p.run();
  await until(() => p.agent.seen('session').length && fs.readdirSync(p.at('worktrees', 'runs'), { recursive: true }).some(f => String(f).endsWith('half.txt')));
  const file = await ask(p), r = await running;
  assert.deepEqual([codes(r), r.data.state, p.claimed()], [[3, ['STOPPED']], 'continue', false]);
  assert.equal(fs.readFileSync(path.join(r.data.worktree, 'p-1', 'half.txt'), 'utf8'), 'half\n');
  assert.ok((await p.entries()).some(e => e.action === 'stop' && e.key === 'STOPPED') && (await p.entries()).some(e => e.action === 'checkpoint' && e.phase === 'result'), 'recorded, and saved');
  if (file) {
    assert.deepEqual([codes(await p.run()), counted(p)[0]], [[3, ['STOP_REQUESTED']], 1], 'a file that a person made holds until it is removed');
    fs.rmSync(file);
  } else assert.equal(fs.existsSync(p.at('state', 'stop', 'example-tool')), false, 'a request for one run ends with it');
  assert.deepEqual([p.ok(await p.run()).data.state, counted(p)[0]], ['finished', 2]);
});

test('T4-11 during a wait, a review and a diagnosis, too', async t => {
  const p = await runProject(t, { work: [{ crash: true, say: [{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } }] }] }), began = Date.now();
  assert.equal(failure.PAUSES.each[0], 60_000);
  const waiting = p.run();
  await until(() => /Waiting 1 minutes/.test(p.asked.join('\n')));
  p.ok(await p.wz(null, 'run', '--stop'));
  assert.deepEqual(codes(await waiting), [3, ['STOPPED']]);
  assert.ok(Date.now() - began < 58_000, 'it did not wait to the end');
  p.does({ own: true }); p.be({ review: [{ halt: true }, {}] });
  const r = await p.run();
  assert.deepEqual([codes(r), r.data.next], [[3, ['STOPPED']], 'check']);
  assert.deepEqual([p.ok(await p.run()).data.state, counted(p)], ['finished', [2, 2, 0]]);
});

test('T4-11 --stop without a run, and a request for a run that is gone', async t => {
  const p = await runProject(t);
  assert.deepEqual(codes(await p.wz(null, 'run', '--stop')), [3, ['NO_RUN']]);
  fs.mkdirSync(p.at('state', 'stop'), { recursive: true });
  fs.writeFileSync(p.at('state', 'stop', 'example-tool'), JSON.stringify({ process: process.pid + 1, at: '2026-01-01T00:00:00.000Z' }));
  assert.equal(p.ok(await p.run()).data.state, 'finished', 'it holds up nobody else');
});
