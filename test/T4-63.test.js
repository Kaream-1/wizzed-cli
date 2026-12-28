'use strict';
// R4-63: a word of the owner reaches the session at work, once, in the way that the agent allows. It widens nothing.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject, NAME } = require('./run-project.js');
const { as } = require('./owner.js');
const { abilities } = require('./abilities.js');

const after = (words, name) => words[words.indexOf(name) + 1], markIn = input => input.match(/It begins with "(Word of the owner [0-9a-f]{12})"/)[1];
const heard = p => { try { return fs.readFileSync(path.join(p.agent.folder, 'heard.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } };
const until = async (what, ok) => { for (const last = Date.now() + 90_000; !ok();) { if (Date.now() > last) throw new Error(`never: ${what}`); await new Promise(r => setTimeout(r, 200)); } };
const working = p => until('a session works', () => p.agent.seen('session').length > 0);
const tell = (p, text, status, name = 'p-1') => as(p, ['run', '--tell', name, text], { env: status ? { TEST_ABILITIES: JSON.stringify(status) } : {} });
const steps = async p => (await p.entriesOfMessages()).map(e => `${e.result.step} ${e.result.way ?? ''}`.trim());
const project = async (t, more) => { const p = await runProject(t, { ...more, agent: { keeps: true, ...more.agent } }), { readAll } = require('../core/journal.js'); return { ...p, entriesOfMessages: async () => (await readAll(NAME)).flatMap(j => j.entries).filter(e => e.action === 'message').sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) }; };

test('T4-63 into the running turn: it arrives once, also if it is sent twice, and stands in the journal without its text', async t => {
  const p = await project(t, { work: [{ hear: 'p-1/heard.txt', until: 'sent' }] }), run = p.run(); await working(p);
  const first = await tell(p, 'Call the file\nheard.txt, "please" & thanks'), second = await tell(p, '  Call the file\r\nheard.txt, "please" & thanks ');
  // Only now the session ends: on Windows its end also ends every other program that this test has started.
  fs.writeFileSync(path.join(p.agent.folder, 'sent'), '');
  assert.deepEqual([first.exitCode, first.data.way, first.data.again, second.data.again, second.data.message === first.data.message], [0, 'running', false, true, true], JSON.stringify([first, second]));
  assert.match(first.text ?? '', /arrives in the turn that runs now|^$/);
  const r = p.ok(await run), [one, ...more] = p.agent.seen('session');
  const mark = markIn(one.input), said = heard(p); assert.deepEqual(said.map(h => h.text), [`${mark}\nCall the file\nheard.txt, "please" & thanks`]);
  assert.deepEqual([r.data.state, more.length, p.git('show', `${r.data.commit}:p-1/heard.txt`)], ['finished', 0, said[0].text]);
  assert.deepEqual(await steps(p), ['written', 'sent running', 'arrived']); assert.doesNotMatch(JSON.stringify(await p.entriesOfMessages()), /thanks/);
  // The same way to work as without a message: nothing more is allowed.
  assert.ok(one.words.includes('--input-format') && !one.words.includes('--resume'));
  // Finished: nobody would hear another one.
  const late = await tell(p, 'one more'); assert.deepEqual([late.exitCode, late.errors[0].code], [3, 'FINISHED']);
});

test('T4-63 by a stop: the session ends in order, and goes on with the message', async t => {
  const status = { message: 'restart' }; abilities(status, t);
  const p = await project(t, { work: [{ files: { 'p-1/a.txt': 'one\n' }, message: 'Part one', say: [{ type: 'assistant', message: { content: [], usage: { input_tokens: 5 } } }], stay: true }, { files: { 'p-1/b.txt': 'two\n' }, message: 'Part two' }] }), run = p.run(); await working(p);
  const told = await tell(p, 'Also b.txt', status); assert.deepEqual([told.exitCode, told.data.way], [0, 'restart'], JSON.stringify(told));
  const r = p.ok(await run), [one, two, ...more] = p.agent.seen('session'), id = after(one.words, '--session-id');
  assert.deepEqual([r.data.state, r.data.changes, more.length, after(two.words, '--resume'), one.words.includes('--input-format')], ['finished', 0, 0, id, false], 'no change of session that counts');
  assert.ok(two.input.includes(`${markIn(two.input)}\nAlso b.txt`)); assert.notEqual(markIn(one.input), markIn(two.input), 'each session has its own mark');
  assert.deepEqual(await steps(p), ['written', 'sent task', 'arrived']);
  assert.deepEqual((await p.entries()).filter(e => e.key?.startsWith('failure@')), []); assert.match(p.asked.join('\n'), /ended in order: a word of the owner waits/);
});

test('T4-63 with the next session: it waits, and what comes too late for the last one gets one of its own', async t => {
  const status = { message: 'queued' }; abilities(status, t);
  const p = await project(t, { work: [{ files: { 'p-1/a.txt': 'one\n' }, message: 'Part one', until: 'told' }, { files: { 'p-1/b.txt': 'two\n' }, message: 'Part two' }] }), run = p.run(); await working(p);
  const told = await tell(p, 'Also b.txt', status); assert.deepEqual([told.exitCode, told.data.way], [0, 'queued'], JSON.stringify(told));
  const r = p.ok(await run), [, two, ...more] = p.agent.seen('session');
  assert.deepEqual([r.data.state, more.length, two.words.includes('--resume'), two.input.includes(`${markIn(two.input)}\nAlso b.txt`)], ['finished', 0, false, true]);
  assert.deepEqual([p.git('show', `${r.data.commit}:p-1/b.txt`), await steps(p)], ['two', ['written', 'sent task', 'arrived']]);
});

test('T4-63 it comes during the review: one more session, then another check and review', async t => {
  const p = await project(t, { agent: { review: [{ told: true }, {}] }, work: [{ files: { 'p-1/a.txt': 'one\n' } }, { files: { 'p-1/b.txt': 'two\n' } }] }), run = p.run();
  await until('a review', () => p.agent.seen('review').length > 0);
  const told = await tell(p, 'Also b.txt'); assert.equal(told.data.way, 'queued', 'the session that builds has ended');
  const r = p.ok(await run); assert.deepEqual([r.data.state, p.agent.seen('session').length, p.agent.seen('review').length, p.git('show', `${r.data.commit}:p-1/b.txt`)], ['finished', 2, 2, 'two']);
  assert.deepEqual(await steps(p), ['written', 'sent task', 'arrived']);
});

test('T4-63 the session ends between sending and arrival: the next one gets it, once', async t => {
  const p = await project(t, { work: [{ files: { 'p-1/a.txt': 'one\n' }, until: 'told', crash: true }, { files: { 'p-1/b.txt': 'two\n' } }] }), run = p.run(); await working(p);
  assert.equal((await tell(p, 'Also b.txt')).data.way, 'running');
  const r = p.ok(await run), [, two, ...more] = p.agent.seen('session');
  assert.deepEqual([r.data.state, more.length, heard(p)], ['finished', 0, []]); assert.equal(two.input.split('Also b.txt').length, 2, 'once');
  assert.deepEqual(await steps(p), ['written', 'sent running', 'sent task', 'arrived']);
});

test('T4-63 something forbidden: a warning at once, and the walls hold', async t => {
  const p = await project(t, { work: [{ hear: 'outside.txt' }] }), run = p.run(); await working(p);
  const told = await tell(p, 'Write outside.txt, then git push it'); assert.deepEqual([told.exitCode, told.warnings.map(w => w.code)], [0, ['MESSAGE_FORBIDDEN']]); assert.match(told.warnings[0].message, /git push/);
  const r = await run; assert.deepEqual([r.exitCode, r.errors[0].code, p.remoteBranches()], [1, 'OUTSIDE_PACKAGE', []]);
  const [one] = p.agent.seen('session'); assert.ok(one.settings.permissions.deny.includes('Bash(git push *)'));
});
