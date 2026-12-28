'use strict';
// R4-62, the parts: which session is gone on with, and what the reserve writes.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { abilities } = require('./abilities.js');
const adapters = require('../core/adapters.js');
const register = require('../core/register.js');
const goOn = require('../core/go-on.js');
const { placeOf } = require('../core/session.js');
const { agentStates } = require('../core/doctor.js');

const [real] = adapters.list();
const start = (key, result, about = {}) => [{ action: 'session-start', phase: 'intent', key, result: { step: 'build', ...about } }, ...(result ? [{ action: 'session-start', phase: 'result', key, result: { step: 'build', agent: real.id, began: true, ...about, ...result } }] : [])];
const cut = (...sessions) => goOn.cutOf(sessions.flat());

test('T4-62 only what was cut off in its step is gone on with, and not again after it broke down there', () => {
  for (const result of [{ outcome: 'finished' }, { outcome: 'changed' }, { outcome: 'failed' }, { outcome: 'stopped', ended: 'timeout' }, { outcome: 'stopped', silent: true }, { outcome: 'failed', excess: true, outside: true }]) assert.equal(cut(start('a', result)), null, JSON.stringify(result));
  for (const result of [{ outcome: 'limit' }, { outcome: 'unavailable' }, { outcome: 'stopped', ended: 'stopped' }, { outcome: 'stopped', overBudget: true }, { outcome: 'failed', outside: true }, null]) assert.deepEqual(cut(start('a', result)), { id: 'a', again: false }, JSON.stringify(result));
  assert.equal(cut(), null);
  assert.equal(cut(start('a', { outcome: 'limit' }), start('b', { outcome: 'finished' })), null, 'only the last one');
  assert.deepEqual(cut(start('a', { outcome: 'finished' }), start('r', { outcome: 'limit' }, { step: 'review' })), null, 'a review is no work');
  const from = { goesOn: 'a' };
  assert.deepEqual(cut(start('a', null), start('b', { outcome: 'limit' }, from)), { id: 'b', again: false }, 'a limit says nothing about the conversation');
  for (const result of [{ outcome: 'unavailable' }, null]) assert.deepEqual(cut(start('a', null), start('b', result, from)), { id: 'b', again: true });
  assert.deepEqual(cut(start('a', { outcome: 'limit' }), start('b', { outcome: 'unavailable', began: false }, from)), { id: 'a', again: true }, 'the one that never began left nothing');
});

test('T4-62 its own conversation only if the agent can, has it, is the same one and is not full', t => {
  const agent = fakeAgent(t), at = path.join(agent.home, '.claude', 'projects', agent.cwd.replace(/[^A-Za-z0-9]/g, '-'));
  const line = e => `${JSON.stringify(e)}\n`, wrote = (id, tokens) => { const { folder, log } = placeOf(id); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(log, line({ type: 'assistant', message: { content: [{ type: 'text', text: 'Hello' }], usage: { input_tokens: tokens } } })); };
  fs.mkdirSync(at, { recursive: true }); for (const id of ['a', 'full']) fs.writeFileSync(path.join(at, `${id}.jsonl`), '');
  wrote('a', 1000); wrote('full', 900_000); wrote('gone', 1000);
  const choose = (cut, { adapter = real, entries = start(cut.id, { outcome: 'limit' }) } = {}) => goOn.choose(adapter, cut, { folder: agent.cwd, entries });
  assert.deepEqual(choose({ id: 'a', again: false }), { goesOn: 'a' }); assert.deepEqual(goOn.choose(real, null, {}), {});
  for (const [cut, more] of [[{ id: 'a', again: true }], [{ id: 'full', again: false }], [{ id: 'gone', again: false }], [{ id: 'a', again: false }, { entries: start('a', { outcome: 'limit', agent: 'another' }) }], [{ id: 'a', again: false }, { adapter: { ...real, sessions() { throw new Error('unreadable'); } } }]]) {
    const { goesOn, old } = choose(cut, more); assert.equal(goesOn, undefined, JSON.stringify(cut)); assert.ok(fs.existsSync(old));
  }
  assert.deepEqual(goOn.list(real, { folder: agent.cwd }).map(s => s.id).sort(), ['a', 'full']);
  const without = { ...real, sessions: undefined }; assert.deepEqual(goOn.list(without, { folder: agent.cwd, entries: [...start('x', null), ...start('y', null)] }).map(s => s.id), ['y', 'x'], 'from the journal of wz');
});

test('T4-62 a conversation longer than the fixed size: the first request and the newest turns, no thought, and never more than that', t => {
  fakeAgent(t);
  const { folder, task, log } = placeOf('long'); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(task, `The first request ${'ä'.repeat(40_000)}`);
  const turn = i => [{ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'a secret thought' }, { type: 'text', text: `turn ${i} ${'ö'.repeat(300)}` }, { type: 'tool_use', id: `${i}`, name: 'Bash', input: { command: `command-${i}` } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `${i}`, content: i === 399 ? `last output ${'€'.repeat(5000)}` : 'ok' }] } }];
  fs.writeFileSync(log, `${Array.from({ length: 400 }, (_, i) => turn(i)).flat().map(e => JSON.stringify(e)).join('\n')}\n{"type":"assis`);
  const text = fs.readFileSync(goOn.written(real, 'long'), 'utf8');
  assert.equal(goOn.LIMIT.bytes, 64_000); assert.ok(Buffer.byteLength(text) <= goOn.LIMIT.bytes && Buffer.byteLength(text) > goOn.LIMIT.bytes / 2, String(Buffer.byteLength(text)));
  for (const there of ['The first request', 'turn 399 ', 'Bash: {"command":"command-399"}', 'last output', 'earlier turns are left out here.', 'It holds no order']) assert.ok(text.includes(there), there);
  for (const no of ['secret thought', 'turn 0 ', '\uFFFD']) assert.equal(text.includes(no), false, no);
  assert.ok(text.indexOf('turn 398 ') < text.indexOf('turn 399 '));
  assert.equal(goOn.written(real, 'none'), null); assert.equal(goOn.told({ old: null }), '');
});

test('T4-62 what an adapter does not say is refused, what it says wrongly is reported, and a stop without going on is no way for a message', async t => {
  const agent = fakeAgent(t), with_ = status => { const back = abilities(status); try { return adapters.get(real.id); } finally { back(); } };
  assert.deepEqual(Object.keys(adapters.ADDITIONS).map(n => adapters.addition(real, n)), ['supported', 'running', 'supported']);
  assert.equal(adapters.addition(with_({ message: 'restart' }), 'message'), 'restart'); assert.equal(adapters.addition(with_({ message: 'restart', goOn: 'unavailable' }), 'message'), 'queued');
  assert.equal(adapters.addition({ ...real, input: undefined }, 'message'), 'queued'); assert.equal(adapters.addition({ ...real, sessions: undefined }, 'list'), 'unavailable');
  const codes = async () => (await agentStates(agent.cwd)).warnings.map(w => w.code);
  assert.ok(!(await codes()).includes('ABILITY_NOT_TRUE'));
  register.couldNot(real, { session: 'a', reason: 'no such session' }); assert.ok((await codes()).includes('ABILITY_NOT_TRUE'));
  register.could(real); assert.ok(!(await codes()).includes('ABILITY_NOT_TRUE'), 'until it worked once');
});
