'use strict';
// R2-03: the final check runs `fast` and `full` checks in a clean copy of the commit.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder, git, windows, startWz, cli, environment } = require('./helpers.js');
const { claimed, node, SESSION, SCANNER } = require('./claimed-project.js');

const needs = file => `process.exit(require('fs').existsSync(${JSON.stringify(file)}) ? 0 : 1)`;
const short = r => r.data.results.map(x => [x.check, x.result]);
const copies = home => { const f = path.join(home, '.wizzed', 'worktrees'); return fs.existsSync(f) ? fs.readdirSync(f) : []; };

describe('T2-03', { concurrency: 2 }, () => {
  test('T2-03 a file that exists only in the worktree: the test passes there, the final check fails', async t => {
    const p = await claimed(t, [node('unit', needs('only-here.txt')), node('ignored', needs('made/tool.txt')), node('long', '', { stage: 'full' }), node('trip', '', { stage: 'journey' })],
      { files: { 'src.txt': 'new\n', '.gitignore': 'made/\n' } });
    p.write({ 'only-here.txt': 'x', 'made/tool.txt': 'x' });
    const before = git(p.cwd, 'for-each-ref') + git(p.cwd, 'worktree', 'list') + git(p.cwd, 'status', '--porcelain', '--ignored');
    const working = await p.wz(['check']);
    assert.deepEqual([working.exitCode, short(working)], [0, [['unit', 'passed'], ['ignored', 'passed']]]);
    const r = await p.final();
    assert.deepEqual([r.exitCode, short(r)], [1, [['unit', 'failed'], ['ignored', 'failed'], ['long', 'passed'], ['trip', 'passed']]], JSON.stringify(r.errors));
    assert.ok(r.warnings.some(w => w.code === 'UNCOMMITTED'));
    assert.deepEqual(copies(p.home), [], 'the copy is gone');
    assert.equal(git(p.cwd, 'for-each-ref') + git(p.cwd, 'worktree', 'list') + git(p.cwd, 'status', '--porcelain', '--ignored'), before, 'the project is unchanged');
    p.commit({}); // Now both the file and the commit agree, except for the ignored one.
    assert.deepEqual(short(await p.final()), [['unit', 'passed'], ['ignored', 'failed'], ['long', 'passed'], ['trip', 'passed']]);
  });

  test('T2-03 a check sees the commit and not the project: files, line ends, Git and programs', async t => {
    const p = await claimed(t, [
      node('text', `const f = require('fs'); process.exit(f.readFileSync('src.txt', 'latin1') === 'committed\\n' && f.readdirSync('.').sort().join() === '.git,README.md,docs,src.txt,wizzed.json,ü ä' ? 0 : 1)`),
      node('git', `const { execFileSync: x } = require('child_process'); const g = (...w) => x('git', w, { encoding: 'utf8' }).trim();
        const commit = g('rev-parse', 'HEAD'); g('checkout', '-q', '-b', 'mine'); g('-c', 'user.name=a', '-c', 'user.email=a@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'x');
        try { x('git', ['push', '-q', 'origin', 'HEAD:refs/heads/mine'], { stdio: 'ignore' }); process.exit(1); } catch {}
        console.log(commit)`),
      node('tool', `process.exit(process.env.PATH.includes('only-in-project') ? 1 : 0)`),
      { ...node('program', ''), run: ['only-in-project'] },
    ], { files: { 'src.txt': 'committed\n', 'ü ä/x.txt': 'x' } });
    p.write({ 'src.txt': 'changed later\n', [`bin-only-in-project/only-in-project${windows ? '.cmd' : ''}`]: windows ? '@exit 0' : '#!/bin/sh\nexit 0' });
    const bin = path.join(p.cwd, 'bin-only-in-project'); fs.chmodSync(path.join(bin, fs.readdirSync(bin)[0]), 0o755);
    git(p.cwd, 'config', 'core.autocrlf', 'false');
    const branches = git(p.cwd, 'for-each-ref');
    const env = { WZ_SESSION: 'one', PATH: bin + path.delimiter + process.env.PATH, GIT_DIR: path.join(p.cwd, '.git'), GIT_WORK_TREE: p.cwd };
    if (windows) { delete env.PATH; const key = Object.keys(process.env).find(k => k.toUpperCase() === 'PATH'); env[key] = bin + path.delimiter + process.env[key]; }
    const r = await p.final(env);
    assert.deepEqual(short(r), [['text', 'passed'], ['git', 'passed'], ['tool', 'passed'], ['program', 'not_run']], JSON.stringify(r.errors));
    assert.equal(fs.readFileSync(r.data.results[1].log, 'utf8').trim().split('\n').pop(), p.first);
    assert.equal(git(p.cwd, 'for-each-ref'), branches);
  });

  test('T2-03 a check that prepares the copy serves the later ones, but a changed file of the commit is put back and named', async t => {
    const p = await claimed(t, [
      node('install', `const f = require('fs'); f.mkdirSync('parts'); f.writeFileSync('parts/a', ''); f.writeFileSync('src.txt', 'repaired')`, { purpose: 'installs', stage: 'full' }),
      node('unit', `const f = require('fs'); process.exit(f.readFileSync('src.txt', 'utf8') === 'broken\\n' ? 0 : 1)`, { needs: ['parts'] }),
    ], { files: { 'src.txt': 'broken\n' }, change: q => { q.needs = { parts: { probe: [process.execPath, '-e', `console.log(require('fs').existsSync('parts/a'))`], match: '^true$' } }; } });
    const r = await p.final();
    assert.deepEqual([r.exitCode, short(r)], [0, [['install', 'passed'], ['unit', 'passed']]], JSON.stringify(r.errors));
    assert.match(r.warnings.find(w => w.code === 'CHECK_CHANGED_FILES').message, /^install changed files.*: src\.txt$/);
  });

  test('T2-03 removing the copy never follows a link out of it, and leftovers of a dead wz go too', async t => {
    const outside = tempFolder(t); fs.writeFileSync(path.join(outside, 'kept.txt'), 'kept');
    const link = `const f = require('fs'); f.symlinkSync(${JSON.stringify(outside)}, 'away', 'junction'); f.mkdirSync('deep/er', { recursive: true }); f.symlinkSync(${JSON.stringify(outside)}, 'deep/er/away', 'junction'); f.writeFileSync('fixed', ''); f.chmodSync('fixed', 0o444)`;
    const p = await claimed(t, [node('link', link)]), worktrees = path.join(p.home, '.wizzed', 'worktrees');
    const dead = require('child_process').spawnSync(process.execPath, ['-e', '']).pid;
    for (const name of [`check-${dead}-0a`, `check-${process.pid}-0b`, `check-${process.pid}-0c`, 'p-1']) { fs.mkdirSync(path.join(worktrees, name), { recursive: true }); fs.writeFileSync(path.join(worktrees, name, 'x'), ''); }
    fs.utimesSync(path.join(worktrees, `check-${process.pid}-0c`), 1e9, 1e9); // From long before this process: its number belonged to another wz then.
    const r = await p.final();
    assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
    assert.deepEqual(r.warnings.map(w => w.code), ['NO_PACKAGE_FILE', 'CODE_WITHOUT_TEST']);
    assert.deepEqual(copies(p.home).sort(), [`check-${process.pid}-0b`, 'p-1'], 'only what belongs to nobody is removed');
    assert.equal(fs.readFileSync(path.join(outside, 'kept.txt'), 'utf8'), 'kept');
  });

  test('T2-03 it works from a linked worktree and from a shallow clone', async t => {
    const p = await claimed(t, [node('unit', `process.exit(require('fs').existsSync('.git/HEAD') && require('fs').existsSync('src.txt') ? 0 : 1)`)], { claim: false });
    const linked = path.join(tempFolder(t), 'linked'), shallow = path.join(tempFolder(t), 'shallow'), branch = git(p.cwd, 'branch', '--show-current');
    git(p.cwd, 'worktree', 'add', '-q', '-b', 'other', linked, branch);
    git(p.cwd, 'clone', '-q', '--depth', '2', '--no-single-branch', '-b', branch, require('url').pathToFileURL(p.cwd).href, shallow);
    git(shallow, 'config', 'wizzed.targetBranch', 'main');
    for (const [cwd, name] of [[linked, 'p-1'], [shallow, 'p-2']]) {
      await startWz(['claim', name], { cwd, home: p.home, env: SESSION });
      const r = await startWz(['check', '--final', '--json'], { cwd, home: p.home, env: SESSION, before: SCANNER });
      assert.equal(r.exitCode, 0, name + r.stdout);
    }
  });

  test('T2-03 stopped by the keyboard: the copy is gone, and the rest did not run', { skip: windows && 'Windows cannot send this signal to another program' }, async t => {
    const p = await claimed(t, [node('one', `require('fs').writeFileSync(require('os').homedir() + '/begun', ''); setInterval(() => {}, 1000)`), node('two', '')]);
    const child = require('child_process').spawn(process.execPath, [...SCANNER, cli, 'check', '--final', '--json'], { cwd: p.cwd, env: environment(p.home, SESSION) });
    let text = ''; child.stdout.on('data', d => { text += d; });
    const end = new Promise(r => child.on('close', r));
    for (let i = 0; i < 1000 && !fs.existsSync(path.join(p.home, 'begun')); i++) await new Promise(r => setTimeout(r, 20));
    child.kill('SIGINT');
    assert.equal(await end, 4);
    assert.deepEqual(JSON.parse(text).data.results.map(x => x.reason), ['stopped_by_person', 'stopped_by_person']);
    assert.deepEqual([copies(p.home), (await p.status()).data.ready], [[], false]);
  });
});
