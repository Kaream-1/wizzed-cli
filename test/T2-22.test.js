'use strict';
// R2-22: the CI runs the same final check from a released, checksummed copy of wz.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, node } = require('./claimed-project.js');
const { check, load } = require('../core/schema-check.js');
const { root, windows, tempFolder, copyTree, filesIn, git } = require('./helpers.js');
const { maker, release, start } = require('./sample-release.js');
const { pack, write } = require('../Tools/make-release.js');
const { look } = require('../core/ci-agents.js');
const { real } = require('./real-engines.js');

const TEMPLATE = path.join(root, 'templates', 'ci', 'github');

describe('T2-22', { concurrency: 2 }, () => {
  test('T2-22 wz check --ci runs what --final runs, without a claim, and writes the records into a file', async t => {
    const p = await claimed(t, [node('good', ''), node('bad', 'process.exit(3)'), node('gone', '', { run: ['no-such-program'] }), node('long', '', { stage: 'full' }), node('elsewhere', '', { when: ['elsewhere/**'] })], { files: { 'src.txt': 'x', 'test/a.txt': 'x' } });
    const here = await p.final(), stored = p.allRecords().length;
    git(p.cwd, 'checkout', '-q', '--detach');
    const there = await p.wz(['check', '--ci', '--records', 'out/records.jsonl'], { WZ_BRANCH: 'wz/p-1/try' }), file = path.join(p.cwd, 'out', 'records.jsonl');
    assert.deepEqual([there.exitCode, there.data.ready, there.data.package, there.data.records], [1, false, 'p-1', file]);
    for (const part of ['scans', 'results']) assert.deepEqual(there.data[part].map(r => [r.check, r.result, r.reason]), here.data[part].map(r => [r.check, r.result, r.reason]));
    assert.deepEqual(p.codes(there), p.codes(here));
    const records = fs.readFileSync(file, 'utf8').trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(records.map(r => r.check), ['wz.secrets', 'good', 'bad', 'gone', 'long']);
    for (const r of records) {
      assert.deepEqual(check(load('evidence'), r), []);
      assert.deepEqual([r.package, r.commit, r.where.ci, r.logPlace, r.agent, r.model, r.ranIn, r.claimId === records[0].claimId], ['p-1', p.first, true, 'ci', 'ci', null, 'clean_copy', true]);
    }
    assert.equal(p.allRecords().length, stored, 'the evidence of the device stays apart');
  });

  test('T2-22 without a name of the package it still runs, and says so. A weakened test is a warning there', async t => {
    const p = await claimed(t, [node('unit', '')], { claim: false, files: { 'src.txt': 'x', 'test/a.test.js': `test.${'skip'}('a', () => {});\n` } });
    const r = await p.wz(['check', '--ci']);
    assert.deepEqual([r.exitCode, r.data.ready, r.data.package], [0, true, null], JSON.stringify(r.errors));
    assert.deepEqual(r.warnings.map(w => w.code).filter(c => ['PACKAGE_NOT_NAMED', 'TESTS_WEAKENED'].includes(c)), ['PACKAGE_NOT_NAMED', 'TESTS_WEAKENED']);
    assert.equal(JSON.parse(fs.readFileSync(r.data.records, 'utf8').split('\n')[0]).package, 'unknown');
    for (const words of [['--ci', '--final'], ['--ci', '--status'], ['--records', 'x']]) assert.equal((await p.wz(['check', ...words])).exitCode, 2, words.join(' '));
  });
});

// What a project keeps, and the folder into which its CI fetched the release: { home, temp, run(words), change(file, how) }
function project(t, source) {
  const folder = tempFolder(t, 'wz-ci ü ملف 測試 '), home = path.join(folder, 'home'), temp = path.join(folder, 'temp'), tool = path.join(folder, '.wizzed', 'tool'), fetched = path.join(folder, 'fetched');
  for (const f of [home, temp]) fs.mkdirSync(f);
  copyTree(path.join(TEMPLATE, 'tool'), tool);
  const { name } = write(source, fetched);
  fs.renameSync(path.join(fetched, 'wizzed.sha256'), path.join(tool, 'wizzed.sha256'));
  const [program, ...before] = windows ? [path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(tool, 'start.ps1')] : ['/bin/sh', path.join(tool, 'start.sh')];
  return {
    home, temp, archive: path.join(fetched, name), sums: path.join(tool, 'wizzed.sha256'),
    // Without the module path of a newer PowerShell, which would hide commands of this one.
    run: (...words) => start(program, [...before, fetched, ...words], { home, cwd: folder, env: { TEMP: temp, TMP: temp, TMPDIR: temp, PSModulePath: '' } }),
  };
}

test('T2-22 the same files give the same release, with every part of the installer and nothing else', t => {
  const { data, sum, name } = pack(root), again = pack(root), { members } = require('../install/unpack.js'), { PARTS } = require('../install/install.js');
  assert.deepEqual([again.sum, name], [sum, `wizzed-${require('../package.json').version}.tar.gz`]);
  const inside = [...members(data, { unpack: 'tar.gz', path: '.' })];
  const wanted = PARTS.flatMap(p => fs.statSync(path.join(root, p)).isFile() ? [p] : filesIn(path.join(root, p)).map(f => path.relative(root, f).split(path.sep).join('/')));
  assert.deepEqual(inside.map(m => m.name).sort(), wanted.sort());
  for (const m of inside) assert.ok(m.data.equals(fs.readFileSync(path.join(root, m.name))), m.name);
});

test('T2-22 the CI starts wz from the release; one changed byte, and nothing of it is unpacked', async t => {
  const from = await maker(t), p = project(t, release(t, from)), good = fs.readFileSync(p.archive), sums = fs.readFileSync(p.sums, 'utf8');
  const refused = async why => {
    const r = await p.run('--version');
    assert.deepEqual([r.exitCode, r.stdout, fs.readdirSync(p.temp), fs.existsSync(path.join(p.home, '.wizzed')), from.asked], [4, '', [], false, []], r.stderr);
    assert.match(r.stderr, why);
  };
  for (const at of [0, good.length >> 1, good.length - 1]) { const bad = Buffer.from(good); bad[at] ^= 1; fs.writeFileSync(p.archive, bad); await refused(/RELEASE_REFUSED: .*another checksum/); }
  fs.rmSync(p.archive); await refused(/is not there/);
  fs.writeFileSync(p.archive, good);
  for (const [text, why] of [['', /RELEASE_REFUSED/], ['x  y\n', /does not begin with a checksum/], [sums.replace('wizzed-', '../wizzed-'), /names no release/]]) { fs.writeFileSync(p.sums, text); await refused(why); }
  fs.writeFileSync(p.sums, sums);
  const r = await p.run('--version', '--json');
  assert.deepEqual([r.exitCode, r.value?.data.version, path.relative(p.home, r.value?.data.runtime.path ?? '').split(path.sep).slice(0, 3)], [0, '1.0.0', ['.wizzed', 'app', '1.0.0']], r.stderr);
  // The second start fetches nothing, and the exit code of wz is that of the CI.
  const asked = from.asked.length, wrong = await p.run('no-such-command');
  assert.deepEqual([wrong.exitCode, from.asked.length, fs.readdirSync(p.temp)], [2, asked, []], wrong.stderr);
});

const workflow = fs.readFileSync(path.join(TEMPLATE, 'wizzed.yml'), 'utf8');
test('T2-22 T2-31 the template runs no agent, writes nothing, sees no secret and fixes every outside action to a commit', () => {
  const place = '.github/workflows/wizzed.yml', { reports, agents, unread } = look(new Map([[place, workflow], ...filesIn(path.join(TEMPLATE, 'tool')).map(f => [`.wizzed/tool/${path.basename(f)}`, fs.readFileSync(f, 'utf8')])]));
  assert.deepEqual([reports, agents, unread], [[], [], []]);
  const used = [...workflow.matchAll(/\buses:\s*(\S+)/g)].map(m => m[1]);
  assert.ok(used.length >= 3);
  for (const u of used) assert.match(u, /@[0-9a-f]{40}$/);
  assert.match(workflow, /^permissions:\n  contents: read\n/m);
  assert.doesNotMatch(workflow, /\bsecrets\b|: write|pull_request_target/);
  // Text from a pull request never stands in a command itself.
  for (const [line] of workflow.matchAll(/^ *(?:run: (?!\|).*|(?:file=|gh ).*)$/gm)) assert.doesNotMatch(line, /\$\{\{/);
});

test('T2-22 T2-31 the engine finds nothing in the template', { skip: real.skip }, async t => {
  const home = tempFolder(t), place = path.join(home, 'in'), wrapper = require('../engines/wrappers/workflows.js'), engines = require('../core/engines.js');
  real.install(home, 'workflows');
  fs.mkdirSync(path.join(place, '.github', 'workflows'), { recursive: true }); fs.writeFileSync(path.join(place, '.github', 'workflows', 'wizzed.yml'), workflow);
  const engine = engines.list().engines.find(e => e.id === 'workflows'), { words: [program, ...words] } = engines.startOf(engine, wrapper.words({ folder: place }), process.env, path.join(home, '.wizzed', 'engines', 'workflows', engine.version));
  const r = await start(program, words, { home, cwd: place });
  assert.deepEqual([r.exitCode, wrapper.read(r.stdout, place)], [0, []], r.stderr);
});

test('T2-22 what the status command of the template makes of the runs of a commit', () => {
  const { judge } = require('../templates/ci/github/tool/ci-status.js'), run = (name, conclusion, status = 'completed') => ({ name, status, conclusion });
  for (const [runs, code] of [[[], 4], [[run('lint', 'success')], 4], [[run('wizzed (a)', 'success')], 0], [[run('wizzed (a)', 'success'), run('wizzed (b)', null, 'in_progress')], 4], [[run('wizzed (a)', 'success'), run('lint', 'failure')], 1],
    [[run('wizzed', 'cancelled')], 1], [[run('wizzed', 'skipped')], 5], [[run('wizzed (a)', 'success'), run('docs', 'skipped')], 0], [[run('wizzed (a)', 'failure'), run('x', null, 'queued')], 1], [[run('wizzed-like', 'success')], 4]]) assert.equal(judge(runs)[0], code, JSON.stringify(runs));
});
