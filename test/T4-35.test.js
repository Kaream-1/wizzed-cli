'use strict';
// R4-35: a session that a person starts by hand gets the state and is refused edits without a claim. That is an early warning; with it, with
// one that crashes and without it, nothing without a claim becomes ready. Another project notices nothing.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { stateProject, proofs } = require('./state-project.js');
const { cli, windows, tempFolder, environment, layOut, git, filesIn } = require('./helpers.js');
const early = require('../core/early-warning.js');
const adapters = require('../core/adapters.js');
const { placeOf } = require('../core/session.js');

const agent = adapters.get('claude').early, hooks = JSON.parse(agent.settings().text).hooks;
const line = hooks.PreToolUse[0].hooks[0].command;
const startOf = (cwd, source = 'startup') => ({ hook_event_name: 'SessionStart', source, cwd, session_id: 's' });
const editOf = (cwd, file, tool = 'Write') => ({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { [tool === 'NotebookEdit' ? 'notebook_path' : 'file_path']: file }, cwd, session_id: 's' });
// As the agent calls it: the event comes over standard input, the answer is one line.
function call(event, { home, cwd = event.cwd, env = {}, words = [process.execPath, cli, 'early', 'claude'] }) {
  const r = spawnSync(words[0], words.slice(1), { cwd, env: environment(home, env), input: JSON.stringify(event), encoding: 'utf8', windowsHide: true });
  return { exitCode: r.status, stderr: r.stderr, said: r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null };
}
// The shell with which the agent starts such a line: on Windows the one that comes with Git.
function shell() {
  for (let at = path.resolve(git(process.cwd(), '--exec-path')); path.dirname(at) !== at; at = path.dirname(at)) if (fs.existsSync(path.join(at, 'bin', 'bash.exe'))) return path.join(at, 'bin', 'bash.exe');
  throw new Error('no shell beside Git');
}
const bash = windows ? shell() : 'sh';
const byLine = home => ({ home, words: [bash, '-c', line] });

test('T4-35 a session gets the state at its start and after a compaction', async t => {
  const p = await stateProject(t, { packages: { 'p-ok': {}, 'p-said': {}, 'p-new': { title: 'Something new', acceptance: proofs('unit', 'more') } } });
  await p.work('p-ok');
  await p.work('p-said', { names: null, message: 'p-said is done' });
  const first = call(startOf(p.cwd), p);
  assert.deepEqual([first.exitCode, first.said.hookEventName], [0, 'SessionStart'], first.stderr);
  const text = first.said.additionalContext;
  assert.match(text, /^Finished: 1 of 3: p-ok$/m);
  assert.match(text, /^- p-said .*: reported, 0 of 1 criteria proven/m);
  assert.match(text, /^- p-new "Something new": open, 0 of 2/m);
  assert.match(text, /p-said.*\[finished_without_evidence-[0-9a-f]{8}\]/);
  assert.match(text, /Nothing is held on this branch \(main\)/);
  assert.match(text, /How to go on: node ".*core\/cli\.js" --guide start$/m, 'the first command can be copied as it stands');
  // Only who has a name is told so: the others have to put it before a command.
  assert.doesNotMatch(text, /WZ_SESSION/); assert.match(call(startOf(p.cwd), { ...p, env: { WZ_SESSION: 'mine', WZ_AGENT: 'any' } }).said.additionalContext, /^This session has its name already: WZ_SESSION is "mine"/m);

  p.git('checkout', '-q', '-b', 'wz/p-new/1'); p.ok(await p.wz('mine', 'state', '--answer', text.match(/finished_without_evidence-[0-9a-f]{8}/)[0], 'repair'));
  p.ok(await p.wz('mine', 'claim', 'p-new'));
  p.commit({ 'p-new/a.txt': '1\n' }, 'A beginning\n\nFailed: the short way'); await p.prove('p-new', ['unit']);
  // The state is worked out again after a compaction, and now there is a package with its packet.
  const later = call(startOf(p.cwd, 'compact'), p).said.additionalContext;
  assert.match(later, /Held on this branch \(wz\/p-new\/1\): p-new by session mine/);
  assert.match(later, /## Open criteria\n- a2: more/); assert.match(later, /## Finished criteria\n- a1: unit/); assert.match(later, /## Failed approaches\n- the short way/);
  // Proven, but the owner has not merged it: from the target branch it is not there.
  await p.prove('p-new', ['unit', 'more']); p.ok(await p.wz('mine', 'claim', 'p-new', '--release')); p.git('checkout', '-q', 'main');
  const last = call(startOf(p.cwd), p).said.additionalContext;
  assert.match(last, /^Finished: 1 of 3: p-ok$/m); assert.match(last, /^Proven, but not on main yet: p-new on wz\/p-new\/1\. The owner decides/m);
  assert.equal(hooks.SessionStart[0].matcher, undefined, 'every beginning counts: new, resumed, cleared, compacted');
});

test('T4-35 the text stays short enough for the agent, however large the project is', async t => {
  const long = 'w'.repeat(300), many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p-${i}`, { title: `${long} ${i}` }]));
  const p = await stateProject(t, { packages: { ...many, 'p-big': { goal: long.repeat(20), acceptance: Array.from({ length: 40 }, (_, i) => ({ id: `a${i}`, statement: `${long} ${i}`, proof: 'check:unit' })) } } });
  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('s', 'claim', 'p-1'));
  for (let i = 0; i < 30; i++) p.commit({ 'p-1/a.txt': `${i}` }, `Step ${i} ${long}\n\nDecision: ${i} ${long}`);
  const text = await early.start(p.cwd);
  assert.ok(text.length <= early.ROOM, `${text.length}`); assert.match(text, /and \d+ more: wz state/); assert.match(text, /# Package p-1/); assert.match(text, /Left out because space is short/);
  p.git('checkout', '-q', '-b', 'wz/p-big/1', 'main'); p.ok(await p.wz('s', 'claim', 'p-big'));
  const big = await early.start(p.cwd);
  assert.ok(big.length <= early.ROOM); assert.match(big, /p-big is too long for this place\. Read wz state p-big/);
});

test('T4-35 an edit without a claim is refused, and what comes before a claim is not', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {} } }), at = (...parts) => path.join(p.cwd, ...parts), other = tempFolder(t);
  p.commit({ '.gitignore': 'out/\n', 'p-1/a.txt': '1\n' });
  const why = await early.edit([at('p-1', 'a.txt')]);
  assert.match(why, /p-1\/a\.txt was not changed, because no package is held on the branch main/); assert.match(why, /claim <package>/);
  assert.ok(await early.edit([at('new', 'deep', 'b.txt')]), 'also in a folder that is not there yet');
  assert.ok(await early.edit([path.join(other, 'x.txt'), at('p-1', 'a.txt')]), 'one of several is enough');
  assert.ok(await early.edit([at('docs', 'guide', 'first.md')]));
  for (const free of [['.wizzed', 'packages', 'p-2.json'], ['wizzed.json'], ['docs', 'changes', 'x.md'], ['docs', 'plan', 'scope', 'index.md'], ['docs', 'behaviour', 'area.md'], ['out', 'x.txt']]) assert.equal(await early.edit([at(...free)]), null, free.join('/'));
  assert.equal(await early.edit([path.join(other, 'x.txt')]), null, 'outside of any project');

  // A claim counts for its branch, wherever that is checked out.
  const tree = path.join(tempFolder(t), 'tree'); p.git('worktree', 'add', '-q', '-b', 'wz/p-1/1', tree);
  const { claimPackage } = require('../core/resume.js'), { present } = require('../core/check.js');
  await claimPackage(await present(tree), 'p-1', { agent: 'any', session: 's' });
  assert.equal(await early.edit([path.join(tree, 'p-1', 'a.txt')]), null);
  assert.ok(await early.edit([at('..', path.basename(tree), '..', 'nothing', '..', path.basename(tree), 'p-1', 'a.txt')]) === null, 'the same file by another way');
  git(tree, 'checkout', '-q', '--detach');
  assert.match(await early.edit([path.join(tree, 'p-1', 'a.txt')]), /on this commit without a branch/);

  const link = path.join(other, 'link'); fs.symlinkSync(path.join(tree, 'p-1'), link, 'junction');
  assert.ok(await early.edit([path.join(link, 'a.txt')]), 'a link leads into the project');
});

test('T4-35 each tool that writes is refused in the words of the agent, and only those are asked', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {} } }), tools = hooks.PreToolUse[0].matcher.split('|');
  assert.deepEqual([...tools].sort(), ['Edit', 'NotebookEdit', 'Write']);
  for (const tool of tools) {
    const { exitCode, said } = call(editOf(p.cwd, path.join(p.cwd, 'x'), tool), p);
    assert.deepEqual([exitCode, said.hookEventName, said.permissionDecision], [0, 'PreToolUse', 'deny'], tool); assert.match(said.permissionDecisionReason, /no package is held/);
  }
  assert.deepEqual(call({ ...editOf(p.cwd, 'x'), tool_name: 'Read' }, p).said, null);
  for (const wrong of ['', '{', 'null']) assert.equal(spawnSync(process.execPath, [cli, 'early', 'claude'], { cwd: p.cwd, env: environment(p.home), input: wrong, windowsHide: true }).status, 2, 'no event');
  // A session that wz started has its own packet.
  const id = '12345678-1234-1234-1234-123456789abc'; fs.mkdirSync(placeOf(id).folder, { recursive: true });
  for (const event of [startOf(p.cwd), editOf(p.cwd, path.join(p.cwd, 'x'))]) assert.deepEqual(call(event, { ...p, env: { WZ_SESSION: id } }), { exitCode: 0, stderr: '', said: null });
});

test('T4-35 another project notices nothing, and a broken profile is told', async t => {
  const home = tempFolder(t), cwd = tempFolder(t, 'other '), snapshot = () => filesIn(cwd).map(f => [f, fs.readFileSync(f, 'latin1')]);
  const silent = () => { for (const event of [startOf(cwd), editOf(cwd, path.join(cwd, 'a.txt'))]) assert.deepEqual(call(event, { home }), { exitCode: 0, stderr: '', said: null }); };
  silent(); // No repository.
  git(cwd, 'init', '-q', '-b', 'trunk', '--template='); silent(); // Without a commit, and Git knows no target branch.
  fs.writeFileSync(path.join(cwd, 'a.txt'), '1'); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'one'); git(cwd, 'checkout', '-q', '-b', 'main');
  const before = snapshot(); silent(); assert.deepEqual(snapshot(), before); assert.equal(fs.existsSync(path.join(home, '.wizzed')), false);

  fs.writeFileSync(path.join(cwd, 'wizzed.json'), '{'); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'two');
  assert.match(call(startOf(cwd), { home }).said.additionalContext, /its state could not be worked out: .*wizzed\.json/);
  const { exitCode, said } = call(editOf(cwd, path.join(cwd, 'a.txt')), { home });
  assert.deepEqual([exitCode, said], [2, null], 'the line of the settings makes a notice of it');
});

test('T4-35 with the entry, with one that crashes and without one: nothing without a claim becomes ready', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {} } }), home = path.join(tempFolder(t), 'a home ü'), file = path.join(p.cwd, 'p-1', 'a.txt'), event = editOf(p.cwd, file);
  fs.mkdirSync(home);
  // Without wz on this device.
  assert.deepEqual(call(event, byLine(tempFolder(t))), { exitCode: 0, stderr: '', said: null });
  // With it.
  const { start } = layOut(home);
  assert.equal(call(event, byLine(home)).said?.permissionDecision, 'deny'); assert.match(call(startOf(p.cwd), byLine(home)).said.additionalContext, /^# State of this project/);
  // It crashes, or an older wz does not know the command and ends with 2, which would stop the agent.
  for (const code of [2, 5, 137]) {
    fs.writeFileSync(start, windows ? `@exit /b ${code}\r\n` : `#!/bin/sh\nexit ${code}\n`);
    assert.deepEqual([call(event, byLine(home)).exitCode, call(startOf(p.cwd), byLine(home)).exitCode], [1, 1], `${code}`);
  }

  // Whatever the entry did, the agent went on, wrote and committed. The gate does not know about any of it.
  p.git('checkout', '-q', '-b', 'by-hand'); p.commit({ 'p-1/a.txt': 'work\n' }, 'p-1 is done');
  const refused = await p.wz('s', 'check', '--final');
  assert.deepEqual([refused.exitCode, refused.errors[0].code], [4, 'NO_CLAIM']);
  const state = await p.wz('s', 'state');
  assert.equal(p.known(state)['p-1'] === 'verified', false); assert.equal(state.data.packages[0].finished, false);
});

test('T4-35 the settings are only printed', async t => {
  const p = await stateProject(t), { data, text } = await early.earlyCommand.run({ words: ['claude'], options: { settings: true } });
  assert.equal(data.file, '.claude/settings.json'); assert.ok(text.includes(agent.settings().text)); assert.equal(p.git('status', '--porcelain'), ''); assert.equal(fs.existsSync(path.join(p.cwd, '.claude')), false);
});
