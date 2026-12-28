'use strict';
// R4-67: a session whose context is full writes down where it stands, and later hands over to a new session. Nobody types for it.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root, tempFolder } = require('./helpers.js');
const { fakeAgent } = require('./fake-agent.js');
const adapters = require('../core/adapters.js');
const { guard } = require('../core/guard.js');

const MINUTE = 60_000, claude = adapters.get('claude');
const NOTE = /Then carry on here\. Do not hand over yet/, HANDOVER = /Hand over the work to a new session/;
const usage = tokens => ({ input_tokens: 10, cache_read_input_tokens: tokens - 1010, cache_creation_input_tokens: 1000, output_tokens: 5000 });
const answer = (tokens, more = {}) => ({ type: 'assistant', isSidechain: false, message: { role: 'assistant', stop_reason: 'tool_use', usage: usage(tokens), ...more } });
const shortened = { type: 'system', subtype: 'compact_boundary', isSidechain: false, compactMetadata: { preTokens: 300_000, postTokens: 15_000 } };
const text = lines => lines.map(l => (typeof l === 'string' ? l : JSON.stringify(l)) + '\n').join('');

// The guard on a clock that runs fast: one look is one minute. `percent`: how much of the plan is used. `plan`: [[minutes, what happens then]].
function world(t, percent = () => 10, adapter = claude) {
  fakeAgent(t); // Its profile is the home of this process.
  const start = Date.now(), record = path.join(tempFolder(t), 'record.jsonl'), w = { at: start, plan: [], record, minutes: () => Math.round((w.at - start) / MINUTE) };
  const outside = {
    now: () => w.at,
    read: async () => ({ status: 'ok', windows: [{ windowKey: 'five-hour', usedPercent: percent(w.minutes()), resetsAt: new Date(start + 180 * MINUTE).toISOString() }] }),
    pause: async () => {
      w.at += MINUTE; if (w.minutes() > 3000) throw new Error('no end after two days');
      while (w.plan.length && w.minutes() >= w.plan[0][0]) await w.plan.shift()[1]();
    },
  };
  w.write = (...lines) => { fs.appendFileSync(record, text(lines)); fs.utimesSync(record, new Date(w.at), new Date(w.at)); };
  w.event = (kind, file = record) => guard(adapter, { kind, session: 's1', folder: root, record: file }, outside);
  // The turn runs on after a word: what the record then gets, one line a minute, and the end of the turn after the last one.
  w.goes = (...lines) => { const from = w.minutes(); w.plan = [...lines.map((l, i) => [from + 1 + i, () => w.write(l)]), [from + 5 + lines.length, () => w.event('end')]]; return w.event('work'); };
  w.write(answer(20_000));
  return w;
}

test('T4-67 a record that grows past both sizes, and a word again after every further step', async t => {
  const w = world(t);
  const note = await w.goes(answer(100_000), answer(159_999), answer(165_400), answer(300_000));
  assert.match(note, NOTE); assert.match(note, /165,000 tokens large/); assert.doesNotMatch(note, HANDOVER); assert.equal(w.minutes(), 3);
  const hand = await w.goes(answer(200_000), answer(274_999), answer(276_000));
  assert.match(hand, HANDOVER); assert.match(hand, /276,000 tokens large/); assert.doesNotMatch(hand, NOTE);
  for (const words of [/start_session/, /context "fresh"/, /Do not wait for approval/, /another way of handing over, that one counts/, /one line to paste/, /not allowed stays not allowed/, /start no second one/]) assert.match(hand, words);
  assert.match(await w.goes(answer(280_000), answer(300_999), answer(301_000)), /301,000/);
  assert.equal(await w.goes(answer(302_000), answer(325_999)), null);
  assert.match(await w.goes(answer(326_000)), HANDOVER);

  // At once far past both: only the word that counts.
  const far = world(t);
  assert.match(await far.goes(answer(400_000)), HANDOVER); assert.equal(await far.goes(answer(401_000)), null);
});

test('T4-67 after the conversation was shortened both words come again', async t => {
  const w = world(t);
  assert.match(await w.goes(answer(170_000)), NOTE); assert.match(await w.goes(answer(280_000)), HANDOVER);
  assert.match(await w.goes(shortened, answer(20_000), answer(161_000)), NOTE); assert.match(await w.goes(answer(275_000)), HANDOVER);
  // Shortened to a size between both: no second note, and the word to hand over at its size.
  assert.match(await w.goes(shortened, answer(180_000), answer(270_000), answer(275_500)), /276,000|275,000/);
  // A little less than before is no shortening.
  assert.equal(await w.goes(answer(274_000), answer(276_000)), null);
});

test('T4-67 a session at rest is not woken for it', async t => {
  const w = world(t);
  w.plan = [[2, () => { w.write(answer(290_000, { stop_reason: 'end_turn' })); }], [6, () => w.event('end')]];
  assert.equal(await w.event('begin'), null); assert.equal(w.minutes(), 6);
  w.write(answer(290_000)); assert.equal(await w.event('end'), null);
  // The next turn hears it, as soon as it works.
  assert.match(await w.goes(answer(291_000)), HANDOVER);
  const stopped = world(t);
  stopped.plan = [[2, () => stopped.write(answer(290_000), { type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } })], [9, () => stopped.event('over')]];
  assert.equal(await stopped.event('begin'), null);
});

test('T4-67 the limit of the plan at the same moment: one text', async t => {
  const w = world(t, minutes => minutes < 180 ? 95 : 1);
  w.write(answer(290_000));
  const save = await w.event('begin');
  assert.match(save, /Save the state of your work now/); assert.doesNotMatch(save, HANDOVER);
  assert.match(await w.event('end'), /room again/); assert.equal(w.minutes(), 180);
  assert.match(await w.event('begin'), HANDOVER);
});

test('T4-67 a record that is missing or cannot be read is silence, and so is an agent that tells no size', async t => {
  const quiet = async (w, file) => { w.plan = [[20, () => w.event('end')]]; assert.equal(await w.event('begin', file), null); assert.equal(w.minutes(), 20); };
  const none = world(t); await quiet(none, path.join(path.dirname(none.record), 'none'));
  await quiet(world(t), undefined);
  const broken = world(t); fs.writeFileSync(broken.record, '{"usage": broken\n"usage"\n[1]\nnull\n'); await quiet(broken);
  const { size, successor, ...bare } = claude.guard;
  const old = world(t, undefined, { ...claude, guard: bare }); old.write(answer(300_000)); await quiet(old);
  // It cannot start a session: the person gets the line.
  const alone = world(t, undefined, { ...claude, guard: { ...bare, size } }); alone.write(answer(300_000));
  const hand = await alone.event('begin');
  assert.match(hand, /cannot start a session here/); assert.match(hand, /give the person this one line to paste/); assert.ok(!hand.includes('mcp__'));
});

test('T4-67 what the record of the agent tells', t => {
  const folder = tempFolder(t), size = (...lines) => { const file = path.join(folder, 'r'); fs.writeFileSync(file, text(lines)); return claude.guard.size(file); };
  assert.equal(size(answer(170_000)), 170_000); assert.equal(size(answer(170_000), { type: 'user', message: { content: [{ type: 'tool_result', content: '"usage"' }] } }), 170_000);
  assert.equal(size(answer(90_000), { ...answer(300_000), isSidechain: true }), 90_000); // A subagent has a context of its own.
  assert.equal(size(answer(170_000), { type: 'assistant', message: { model: '<synthetic>', stop_reason: 'stop_sequence', usage: { input_tokens: 0, output_tokens: 0 } } }), 170_000);
  assert.equal(size(answer(170_000), answer(180_000, { stop_reason: 'end_turn' })), null); assert.equal(size(answer(170_000), shortened), null); assert.equal(size(shortened, answer(30_000)), 30_000);
  assert.equal(size(), null); assert.equal(size('no record'), null); assert.equal(claude.guard.size(folder), null); assert.equal(claude.guard.size(undefined), null);
  assert.equal(size(answer(170_000), JSON.stringify(answer(180_000)).slice(0, -20)), 170_000); // Half written.
  assert.equal(size(answer(170_000), { type: 'user', message: { content: 'ü'.repeat(400_000) } }), 170_000); // Far from the end.
  assert.equal(size(answer(170_000), { type: 'user', message: { content: 'x'.repeat(9_000_000) } }), null); // Too far.
  // A subagent starts no guard, so it is never told.
  assert.equal(claude.guard.read(JSON.stringify({ hook_event_name: 'PostToolUse', session_id: 'a', cwd: folder, transcript_path: 'r', agent_id: 'sub' })), null);
});
