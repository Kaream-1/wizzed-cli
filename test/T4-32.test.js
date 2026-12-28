'use strict';
// R4-32: the journal says what a session did, as counted facts, and holds no conversation, no output and no complete command line.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { filesIn } = require('./helpers.js');
const { runProject } = require('./run-project.js');
const activity = require('../core/activity.js');

const use = (id, name, input, tokens = 1000) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }], usage: { input_tokens: 10, cache_read_input_tokens: tokens - 10, cache_creation_input_tokens: 0 } } });
const result = (id, text = 'output of the program', failed = false) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: failed }] } });

test('T4-32 a session with known steps: the journal names its files, programs, exit codes and refusals, and no key', async t => {
  const key = ['wz', 'planted', 'key', '4711'].join('-'), unit = [process.execPath, '-e', 'process.exit(require("fs").readdirSync(".").some(f => f.startsWith("broken-")) ? 1 : 0)'].join(' ');
  const p = await runProject(t);
  p.commit({ 'p-1/old.txt': 'old\n', 'p-1/gone.txt': 'gone\n' }, 'start'); p.git('push', '-q', 'origin', 'main');
  p.does({ files: { 'p-1/new.txt': 'new\n', 'p-1/old.txt': 'other\n', 'p-1/gone.txt': null }, say: [
    { type: 'assistant', message: { content: [{ type: 'text', text: 'a sentence of the conversation' }] } },
    use('1', 'Write', { file_path: 'p-1/new.txt', content: 'new' }), result('1'), use('2', 'Edit', { file_path: 'p-1/taken-back.txt' }), result('2'), use('3', 'Write', { file_path: path.join(p.home, 'elsewhere.txt') }), result('3'),
    use('4', 'Bash', { command: `cd p-1 && API_KEY=${key} git log --token=${key}` }), result('4', `Exit code 3\n${key}`, true),
    use('5', 'Bash', { command: unit }), result('5'), use('6', 'Bash', { command: `${key} --help` }), result('6', 'refused', true), { type: 'system', subtype: 'permission_denied', tool_name: 'Bash' },
    use('7', 'Bash', { command: 'git status' }, 410_000), result('7'),
  ] });
  const r = p.ok(await p.run()).data, entries = await p.entries(), notes = entries.filter(e => e.action === 'activity');
  assert.equal(notes.length, 1);
  assert.deepEqual([notes[0].phase, notes[0].key], ['note', r.session.id]);
  assert.deepEqual(notes[0].result, {
    files: [{ path: 'p-1/gone.txt', change: 'deleted' }, { path: 'p-1/new.txt', change: 'created' }, { path: 'p-1/old.txt', change: 'changed' }], unconfirmed: ['p-1/taken-back.txt', 'outside of the worktree'],
    programs: [{ name: 'git', check: null, exitCode: 3 }, { name: 'node', check: 'unit', exitCode: 0 }, { name: 'other', check: null, exitCode: 'unavailable' }, { name: 'git', check: null, exitCode: 0 }],
    refused: 1, contextPercent: 41, compactions: 0,
  });
  // Start and end stand there with their time and reason.
  assert.deepEqual(entries.filter(e => e.action === 'session-start' && e.key === r.session.id).map(e => [e.phase, e.result.outcome ?? null]), [['intent', null], ['result', 'finished']]);
  const written = filesIn(p.at('state', 'journal')).map(f => fs.readFileSync(f, 'utf8')).join('\n');
  for (const no of [key, 'a sentence of the conversation', 'output of the program', '--token', 'git log', 'elsewhere']) assert.equal(written.includes(no), false, no);
  assert.ok(fs.readFileSync(r.session.log, 'utf8').includes(key), 'the output on this device holds it, for 30 days');
});

test('T4-32 what an agent does not report is "unavailable", and Git still tells the files', async t => {
  const p = await runProject(t), from = p.git('rev-parse', 'main'), about = { root: p.cwd, place: p.cwd, from, profile: { checks: [] } };
  const tree = p.git('rev-parse', `${p.commit({ 'p-1/a.txt': 'one\n' })}^{tree}`), no = 'unavailable';
  assert.deepEqual(await activity.of(null, { ...about, tree }), { files: [{ path: 'p-1/a.txt', change: 'created' }], unconfirmed: no, programs: no, refused: no, contextPercent: no, compactions: no });
  assert.equal((await activity.of(null, { ...about, tree: null })).files, no);
});

test('T4-32 only the name of a program that this computer has is written down', () => {
  for (const [line, name] of [['git push origin main', 'git'], ['"git" status', 'git'], ['A=1 B="x y" git status', 'git'], ['cd a && git status', 'git'], ['# note\ngit status', 'git'], ['not-a-program-4711 x', 'other'], ['A=secret', 'other'], ['', 'other']]) assert.equal(activity.nameOf(line), name, line);
});
