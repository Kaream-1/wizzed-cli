'use strict';
// R1-26: a project without a profile is never changed.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { tempFolder, startWz, git, filesIn } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');
const { commands } = require('../core/cli.js');

const state = folder => filesIn(folder).sort().map(f => `${path.relative(folder, f)} ${createHash('sha256').update(fs.readFileSync(f)).digest('hex')}`);

test('T1-26 no command changes a project without a profile, not even inside .git', async t => {
  const home = tempFolder(t), cwd = makeProject(tempFolder(t));
  git(cwd, 'checkout', '-q', 'main'); git(cwd, 'rm', '-q', 'wizzed.json');
  fs.writeFileSync(path.join(cwd, 'kept.txt'), 'one\n'); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'no profile');
  fs.writeFileSync(path.join(cwd, 'kept.txt'), 'two\n'); fs.writeFileSync(path.join(cwd, 'new.txt'), 'new\n');
  const unchanged = state(cwd), before = ['--require', path.join(__dirname, 'fake-engines.js')];
  const given = { impact: ['kept.txt'], run: ['--commit', 'HEAD'] }, first = { early: 'claude', guard: 'claude' }, always = { release: ['p-1', '--exam'] }; // What an option or a command cannot do without.
  const flags = c => [[], ...Object.entries(c.options ?? {}).filter(([, o]) => o.type === 'boolean').map(([name]) => [`--${name}`, ...given[name] ?? []])];
  const all = Object.entries(commands).flatMap(([name, c]) => flags(c).map(flag => [name, ...Array(c.words[0]).fill(first[name] ?? 'p-1'), ...always[name] ?? [], ...flag, '--json']));
  assert.ok(all.length >= Object.keys(commands).length);
  // On a device with an isolation the trial would open a real one, so here its program cannot be found.
  const key = Object.keys(process.env).find(k => k.toUpperCase() === 'PATH'), without = process.env[key].split(path.delimiter).filter(f => !['sbx', 'sbx.exe'].some(n => fs.existsSync(path.join(f, n)))).join(path.delimiter);
  await Promise.all(all.map(async words => {
    const r = await startWz(words, { cwd, home, before, env: { ...words[0] !== 'release' && { WZ_SESSION: 'one' }, TEST_WEAKNESSES: '[]', ...words.includes('--isolation') && { [key]: without } } });
    const codes = JSON.parse(r.stdout).errors.map(e => e.code), label = `${words.join(' ')}: ${codes}`;
    // The early warning and the usage guard need no profile: they print their entry, or wait for an event of the agent. T4-35 and T4-59 give them events.
    if (['early', 'guard'].includes(words[0])) return assert.deepEqual([r.exitCode, codes], words.includes('--settings') ? [0, []] : [2, ['WRONG_USE']], label);
    // The bans of the owner belong to the device. Without a person nothing is written there either.
    if (words.includes('--bans')) return assert.deepEqual([r.exitCode, codes], [4, ['BANS_MISSING']], label);
    // So does the budget, which is only shown here.
    if (words.includes('--budget')) return assert.deepEqual([r.exitCode, codes], [0, []], label);
    // So do the agents, and what is wrong with one of them is only a warning.
    if (words.includes('--agents')) return assert.deepEqual([r.exitCode, codes], [0, []], label);
    // So does the isolation, and this device has none.
    if (words.includes('--isolation')) return assert.deepEqual([r.exitCode, codes], [3, ['ISOLATION_MISSING']], label);
    // So does the look over all projects. This device names none.
    if (words[0] === 'state' && words.includes('--all')) return assert.deepEqual([r.exitCode, codes], [0, []], label);
    // An exam is held from outside, also without a profile, and none is prepared here. A session would be refused before that (T8-26).
    if (words[0] === 'release') return assert.deepEqual([r.exitCode, codes], [3, ['EXAM_NOT_PREPARED']], label);
    // The doctor does not stop at the profile: it names this fault after those of the installation, here engines that are not there.
    if (words[0] === 'doctor') {
      assert.equal(r.exitCode, 1, label); assert.equal(codes.pop(), 'NO_PROFILE', label);
      assert.ok(codes.length > 0 && codes.every(c => c === 'ENGINE_MISSING'), label);
    } else { assert.equal(r.exitCode, 2, label); assert.equal(codes[0], 'NO_PROFILE', label); }
  }));
  assert.deepEqual(state(cwd), unchanged);
  assert.equal(git(cwd, 'status', '--porcelain'), 'M kept.txt\n?? new.txt');
  assert.equal(fs.existsSync(path.join(home, '.wizzed')), false);
});
