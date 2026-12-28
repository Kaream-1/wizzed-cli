'use strict';
// The connection of the test frame for skills to a real agent, without starting it.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { tempFolder } = require('./helpers.js');
const { questionsIn, reply } = require('../Tools/skills/talk.js');
const agent = require('../adapters/skill-trials/claude.js'), stand = require('./trial-agent.js');

const lines = (...events) => events.map(e => JSON.stringify(e)).join('\n'), use = (name, input) => ({ type: 'assistant', message: { content: [{ type: 'text', text: 'x' }, { type: 'tool_use', name, input }] } });
const end = more => ({ type: 'result', subtype: 'success', is_error: false, result: 'Done.', usage: { input_tokens: 3, cache_creation_input_tokens: 4, cache_read_input_tokens: 5, output_tokens: 6 }, ...more });

test('skill trials: the connection and the stand-in have the same parts', () => assert.deepEqual(Object.keys(agent).sort(), Object.keys(stand).sort()));

test('skill trials: started skills, answer, usage and faults are read', () => {
  assert.deepEqual(agent.read(`${lines(use('Skill', { skill: 'tidy' }), use('Read', { skill: 'no' }), end())}\nno json`), { started: ['tidy'], answer: 'Done.', usage: { input: 7, cached: 5, output: 6 }, refused: null, fault: null });
  assert.equal(agent.read(lines(end({ permission_denials: [{ tool_name: 'Bash' }] }))).refused, 1);
  assert.deepEqual(agent.read(lines(end())).started, []);
  assert.match(agent.read(lines(end({ is_error: true, result: 'limit' }))).fault, /limit/);
  assert.match(agent.read(lines(end({ subtype: 'error_max_turns' }))).fault, /error_max_turns/);
  assert.match(agent.read('').fault, /no result/);
});

test('skill trials: a session gets nothing of the person, and only the programs of its case', () => {
  const words = agent.words({ prompt: '--x', model: 'small', commands: ['node'] }), after = w => words[words.indexOf(w) + 1];
  assert.deepEqual(words.slice(-2), ['--', '--x']); assert.equal(after('--model'), 'small'); assert.equal(after('--setting-sources'), 'project');
  assert.match(JSON.parse(after('--settings')).claudeMdExcludes[0], /^[^\\]+\/\*\*$/);
  assert.ok(after('--allowedTools').includes('Bash(node *)')); assert.match(after('--append-system-prompt'), /You may run node, and/); assert.ok(!agent.words({ prompt: 'x', model: null, commands: [] }).join(' ').includes('Bash'));
  const env = agent.environment({ CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', WZ_AGENT: 'y', PATH: 'z' });
  assert.deepEqual(env, { PATH: 'z', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' });
});

test('skill trials: a talk goes on in its own session, and a session without one keeps nothing', () => {
  const id = '0b8f0f52-8a58-4a0e-9d3c-3f0d3e0b7a11', words = session => agent.words({ prompt: 'x', model: null, commands: [], session }), after = (l, w) => l[l.indexOf(w) + 1];
  assert.ok(words().includes('--no-session-persistence')); assert.ok(!words().includes('--resume') && !words().includes('--session-id'));
  assert.equal(after(words({ id, goesOn: false }), '--session-id'), id); assert.ok(!words({ id, goesOn: false }).includes('--no-session-persistence'));
  assert.equal(after(words({ id, goesOn: true }), '--resume'), id); assert.ok(!words({ id, goesOn: true }).includes('--session-id'));
});

test('skill trials: only the kept session of the trial is removed', t => {
  const home = tempFolder(t), id = '0b8f0f52-8a58-4a0e-9d3c-3f0d3e0b7a11', other = id.replace('0b', '1c'), at = (...p) => path.join(home, 'projects', ...p);
  for (const f of [[`alone/${id}.jsonl`], [`alone/${id}/tool/x.txt`], [`shared/${id}.jsonl`], [`shared/${other}.jsonl`], [`third/${other}.jsonl`]]) { fs.mkdirSync(path.dirname(at(...f)), { recursive: true }); fs.writeFileSync(at(...f), 'x'); }
  const forget = (...ids) => { const r = spawnSync(process.execPath, ['-e', "const a = require(process.argv[1]); for (const id of process.argv.slice(2)) a.forget(id);", require.resolve('../adapters/skill-trials/claude.js'), ...ids], { encoding: 'utf8', windowsHide: true, env: { ...process.env, CLAUDE_CONFIG_DIR: home } }); assert.equal(r.status, 0, r.stderr); };
  forget('..', 'shared', '*');
  assert.deepEqual(fs.readdirSync(at()).sort(), ['alone', 'shared', 'third']);
  forget(id);
  assert.deepEqual(fs.readdirSync(at()).sort(), ['shared', 'third']); assert.deepEqual(fs.readdirSync(at('shared')), [`${other}.jsonl`]);
});

test('skill trials: the questions of a message', () => {
  assert.deepEqual(questionsIn('I read v1.2 of it. How long, at most?\n\n1. **Who** pays? And when?\n- No question.\n???'), ['How long, at most?', 'Who pays?', 'And when?']);
  assert.deepEqual(questionsIn('Done.'), []);
});

test('skill trials: the owner answers only what was asked, once, and asks for the files at the end', () => {
  const talk = { answers: [{ asks: 'how long|hours', says: 'Four hours.' }, { asks: 'pay', says: 'We will see.' }], else: 'I do not know.', end: 'Now write it.', turns: 3 };
  assert.equal(reply(talk, 'For how LONG?', []), 'Four hours.');
  assert.equal(reply(talk, 'How long? Do they pay?', []), 'Four hours.\nWe will see.');
  assert.equal(reply(talk, 'They pay after hours. Which colour?', []), 'I do not know.'); // The words stand in no question.
  assert.equal(reply(talk, 'How long, again? Do they pay?', ['Four hours.']), 'We will see.');
  assert.equal(reply(talk, 'How long, again?', ['Four hours.\nWe will see.']), 'I do not know.');
  // Named as open, but not asked: a person who is there answers it, and has nothing to add otherwise.
  assert.equal(reply(talk, 'One open question is for you to decide: how long it lasts.', []), 'Four hours.');
  assert.equal(reply(talk, '- Whether people pay (open)\n- It lasts some hours.', []), 'We will see.');
  assert.equal(reply(talk, 'What happens then? I recommend at most two hours.', []), 'Four hours.'); // Who wants another number says so.
  assert.equal(reply(talk, '- People pay at once. (proposed)', []), 'We will see.');
  assert.equal(reply(talk, 'Whether it is blue is open.', []), 'Now write it.');
  assert.equal(reply(talk, 'All is written.', []), 'Now write it.');
  assert.equal(reply(talk, null, []), 'Now write it.');
  assert.equal(reply(talk, 'And pay?', ['a', 'b', 'c']), 'Now write it.');
  assert.equal(reply(talk, 'And pay?', ['a', 'Now write it.']), null);
});
