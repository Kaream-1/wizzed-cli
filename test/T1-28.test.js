'use strict';
// R1-28: an engine is started only from its own folder and only if its files are those of the release. With the parts of R1-27 that
// the installer gives: only the named addresses, a wrong checksum and an unreachable maker are named, nothing takes their place.
const claude = require('../core/adapters.js').get('claude');
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { root, windows, tempFolder, filesIn } = require('./helpers.js');
const { NODE, entry, zip, maker, release, install, start, shell, bin } = require('./sample-release.js');
const { makeProject } = require('./sample-project.js');
const engines = require('../core/engines.js');
const { unpack } = require('../install/unpack.js');

const toolFolder = (home, version = '1.0') => path.join(home, '.wizzed', 'engines', 'tool', version);
const wz = (home, words, more) => start(process.execPath, [path.join(home, '.wizzed', 'app', '1.0.0', 'core', 'cli.js'), ...words, '--json'], { home, ...more });

function project(t, run) {
  const cwd = makeProject(tempFolder(t), p => { p.checks = [{ id: 'scan', purpose: 'safe', run, cwd: '.', when: ['**'], needs: [], stage: 'fast', timeoutSeconds: 60 }]; p.needs = {}; delete p.impact; });
  fs.writeFileSync(path.join(cwd, 'new.txt'), 'new');
  return cwd;
}

test('T1-28 the installer asks only the named addresses, and the engine is started from its own folder only', async t => {
  const home = tempFolder(t), from = await maker(t), folder = release(t, from);
  const agent = path.join(home, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(agent)); fs.writeFileSync(agent, '{"own":true}');
  const first = await install(folder, home);
  assert.equal(first.exitCode, 0, first.stdout + first.stderr);
  assert.deepEqual([...new Set(from.asked)].sort(), Object.keys(from.files).sort());
  assert.ok(!fs.existsSync(path.join(toolFolder(home), 'lib', 'left-out')));
  assert.equal((await shell(bin(home, 'wz'), ['--version'], { home })).stdout.trim(), 'wz 1.0.0');
  assert.equal((await shell(bin(home, 'wz'), ['no-such-command'], { home })).exitCode, 2);

  // A program of the same name comes first on the search path and in the project.
  const cwd = project(t, ['wz:tool', 'env']), false_ = path.join(home, 'false');
  for (const place of [false_, cwd]) { fs.mkdirSync(place, { recursive: true }); for (const n of ['tool', 'tool.cmd', 'wz:tool'].filter(n => !windows || !n.includes(':'))) fs.writeFileSync(path.join(place, n), 'exit 0\n', { mode: 0o755 }); }
  const key = Object.keys(process.env).find(k => k.toUpperCase() === 'PATH');
  const env = { [key]: false_ + path.delimiter + process.env[key], ANY_API_KEY: 'secret', NODE_OPTIONS: '--no-warnings' };
  const good = await wz(home, ['check'], { cwd, env });
  assert.equal(good.exitCode, 0, good.stdout);
  const seen = JSON.parse(fs.readFileSync(good.value.data.results[0].log, 'utf8'));
  assert.equal(seen.TOOL_REPORTS, 'off');
  assert.equal(seen.ANY_API_KEY, undefined);
  assert.equal(seen.NODE_OPTIONS, undefined);
  for (const name of ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME']) assert.equal(seen[name], path.join(home, '.wizzed', 'state', 'engines', 'tool'));

  // One byte changed, one file more, one file less, the folder gone: never started.
  const script = path.join(toolFolder(home), 'lib', 'tool.js'), text = fs.readFileSync(script);
  const changed = Buffer.from(text); changed[0] ^= 1;
  for (const [spoil, heal] of [
    [() => fs.writeFileSync(script, changed), () => fs.writeFileSync(script, text)],
    [() => fs.writeFileSync(path.join(toolFolder(home), 'more.js'), ''), () => fs.rmSync(path.join(toolFolder(home), 'more.js'))],
    [() => fs.rmSync(script), () => fs.writeFileSync(script, text)],
    [() => fs.renameSync(toolFolder(home), toolFolder(home, 'x')), () => {}],
  ]) {
    spoil();
    const r = await wz(home, ['check'], { cwd, env });
    assert.equal(r.exitCode, 4);
    assert.equal(r.value.data.results[0].result, 'not_run');
    assert.equal(r.value.data.results[0].reason, 'missing_need: tool');
    assert.match(r.value.errors[0].message, /wz-install/);
    heal();
  }
  // The repair needs no maker: the files are kept.
  await from.close();
  const again = await shell(bin(home, 'wz-install'), ['--json'], { home });
  assert.equal(again.exitCode, 0, again.stdout + again.stderr);
  assert.deepEqual(again.value.data.engines.find(e => e.id === 'tool').from, ['kept']);
  assert.equal((await wz(home, ['check'], { cwd, env })).exitCode, 0);
  assert.ok(!fs.existsSync(toolFolder(home, 'x')), 'what no release names is removed');
  assert.deepEqual(claude.guard.put(JSON.parse(fs.readFileSync(agent, 'utf8')), null), { own: true }); // Only the usage guard came (R4-59).
  // The shell of Windows, with which wz holds the programs of a check, makes AppData.
  assert.deepEqual(fs.readdirSync(home).filter(n => n !== 'AppData').sort(), ['.claude', '.wizzed', 'false']);
});

test('T1-28 an engine that is a script starts with the program that runs wz, and stays apart from the settings of the user', async t => {
  const home = tempFolder(t), from = await maker(t), folder = release(t, from, { change: (list, sum) => { const files = list[1].files.slice(1); Object.assign(list[1], { files, sums: sum(files), start: { [engines.system]: ['{runtime}', '{engine}/lib/tool.js'] } }); } });
  assert.equal((await install(folder, home)).exitCode, 0);
  assert.deepEqual(fs.readdirSync(toolFolder(home)), ['lib'], 'it brings no program of its own');
  const r = await wz(home, ['check'], { cwd: project(t, ['wz:tool', 'env']), env: { ANY_API_KEY: 'secret' } });
  assert.equal(r.exitCode, 0, r.stdout);
  const seen = JSON.parse(fs.readFileSync(r.value.data.results[0].log, 'utf8'));
  assert.deepEqual([seen.ANY_API_KEY, seen.HOME], [undefined, path.join(home, '.wizzed', 'state', 'engines', 'tool')]);
});

test('T1-28 a starter that the release brings itself is taken from the folder of the release', t => {
  const e = entry({ start: { [engines.system]: ['{runtime}', '{release}/engines/x.js', '{engine}/tool'] } });
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }, home = tempFolder(t);
  t.after(() => { for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  assert.deepEqual(engines.startOf(e, ['go'], {}, '/of/the/engine').words, [process.execPath, `${engines.RELEASE}/engines/x.js`, '/of/the/engine/tool', 'go']);
  for (const [id, words] of engines.list().engines.flatMap(x => Object.values(x.start).map(w => [x.id, w]))) for (const w of words.filter(w => w.startsWith('{release}/'))) assert.ok(fs.existsSync(w.replace('{release}', engines.RELEASE)), `${id}: ${w}`);
});

test('T1-28 an unknown engine is named and nothing is searched', async t => {
  const home = tempFolder(t), cwd = project(t, ['wz:no-such-engine']);
  const r = await start(process.execPath, [path.join(root, 'core', 'cli.js'), 'check', '--json'], { home, cwd });
  assert.equal(r.exitCode, 4);
  assert.equal(r.value.data.results[0].reason, 'missing_need: no-such-engine');
});

test('T1-28 a wrong checksum, an unreachable maker and another address are named, and the rest is installed', async t => {
  const other = await maker(t), from = await maker(t), tail = p => p.split('/').pop();
  const cases = {
    'another checksum': f => { from.files[f] = Buffer.concat([from.files[f].subarray(0, -1), Buffer.from('x')]); },
    'answered 404': f => { delete from.files[f]; },
    'does not name': f => { other.files['/x'] = from.files[f]; from.files[f] = `${other.address}/x`; },
    'larger than': f => { from.files[f] = Buffer.concat([from.files[f], Buffer.from('x')]); },
  };
  await Promise.all(Object.entries(cases).map(async ([says, spoil], i) => {
    const home = tempFolder(t), folder = release(t, from, { tool: `1.${i}` });
    spoil(`/tool-1.${i}.zip`);
    const r = await install(folder, home);
    assert.equal(r.exitCode, 4, says);
    assert.match(r.value.errors[0].message, new RegExp(`^tool .*tool-1\\.${i}\\.zip: .*${says}`));
    assert.deepEqual(r.value.data.engines.map(e => e.id), ['runtime']);
    assert.ok(!fs.existsSync(toolFolder(home, `1.${i}`)));
    assert.equal((await wz(home, ['--version'])).exitCode, 0);
  }));
  assert.deepEqual(other.asked, [], `asked ${other.asked.map(tail)}`);
});

test('T1-28 files from a folder count only with the right checksum, and never if they may not be passed on', async t => {
  const home = tempFolder(t), second = tempFolder(t), from = await maker(t), share = tempFolder(t);
  const folder = release(t, from), closed = release(t, from, { change: list => { list[1].mayBePassedOn = false; } });
  for (const [name, data] of Object.entries(from.files)) fs.writeFileSync(path.join(share, name.slice(1)), data);
  await from.close();
  const good = await install(folder, home, ['--from', share]);
  assert.equal(good.exitCode, 0, good.stdout);
  assert.deepEqual(good.value.data.engines[0].from, ['folder']);
  const refused = await install(closed, second, ['--from', share]);
  assert.equal(refused.exitCode, 4);
  assert.match(refused.value.errors[0].message, /may not be passed on/);
});

test('T1-28 a set is installed only when it is asked for, and stays', async t => {
  const home = tempFolder(t), from = await maker(t), folder = release(t, from, { change: list => { list[1].set = 'extra'; } });
  const ids = r => r.value.data.engines.map(e => e.id);
  assert.deepEqual(ids(await install(folder, home)), ['runtime']);
  assert.deepEqual(ids(await install(folder, home, ['--set', 'extra'])), ['runtime', 'tool']);
  assert.deepEqual(ids(await install(folder, home)), ['runtime', 'tool']);
  assert.equal((await install(folder, home, ['--set', 'none'])).exitCode, 2);
});

test('T1-28 the start script fetches the runtime by itself, and refuses a wrong one', async t => {
  const from = await maker(t), folder = release(t, from), script = path.join(folder, 'install', windows ? 'install.cmd' : 'install.sh');
  const home = tempFolder(t), other = tempFolder(t), name = Object.keys(from.files).find(f => !f.includes('tool'));
  const good = await shell(script, ['--json'], { home });
  assert.equal(good.exitCode, 0, good.stdout + good.stderr);
  assert.equal((await shell(bin(home, 'wz'), ['--version'], { home })).stdout.trim(), 'wz 1.0.0');
  from.files[name] = Buffer.concat([from.files[name], Buffer.from('x')]);
  const bad = await shell(script, ['--json'], { home: other });
  assert.equal(bad.exitCode, 4, bad.stdout + bad.stderr);
  assert.match(bad.stderr, /runtime: .*another checksum/);
  assert.ok(!fs.existsSync(path.join(other, '.wizzed', 'app', '1.0.0', 'runtime', NODE)));
});

test('T1-28 the list of engines: what is missing or double is refused', () => {
  const faults = change => { const e = entry(); change(e); try { engines.parse(JSON.stringify({ schemaVersion: 1, engines: [entry({ id: 'first' }), e] }), 'x'); return []; } catch (error) { return error.errors.map(x => x.message); } };
  assert.deepEqual(faults(() => {}), []);
  for (const [field, change] of [['licence', e => { delete e.licence; }], ['licence', e => { e.licence = ' '; }], ['id', e => { e.id = 'first'; }], ['id', e => { e.id = 'files'; }], ['sums', e => { e.sums = {}; }],
    ['version', e => { e.version = '../x'; }], ['files\\[0\\].url', e => { e.files[0].url = 'http://example.invalid/x'; }], ['files\\[0\\].path', e => { e.files[0].path = '../x'; }]]) {
    assert.match(faults(change).join(), new RegExp(`engines\\[1\\]\\.${field}`), field);
  }
});

test('T1-28 an archive cannot write outside its folder', t => {
  const tar = (name, type = '0', link = '', content = '') => {
    const head = Buffer.alloc(512), data = Buffer.from(content);
    head.write(name, 0); head.write('0000644\0', 100); head.write(data.length.toString(8).padStart(11, '0') + '\0', 124); head.write(type, 156); head.write(link, 157);
    return Buffer.concat([head, data, Buffer.alloc((512 - data.length % 512) % 512)]);
  };
  const gz = (...parts) => zlib.gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)])), file = kind => ({ path: 'in', unpack: kind });
  for (const name of ['../x', '/x', 'a/../../x', 'C:x', 'a\\..\\x', 'a.', 'a?']) {
    assert.throws(() => unpack(zip({ [name]: 'x' }), file('zip'), tempFolder(t)), /holds the name/, name);
    assert.throws(() => unpack(gz(tar(name)), file('tar.gz'), tempFolder(t)), /holds the name/, name);
  }
  for (const link of ['../../x', '/etc/x']) assert.throws(() => unpack(gz(tar('a', '2', link)), file('tar.gz'), tempFolder(t)), /leads out/);
  assert.throws(() => unpack(gz(tar('a', '3')), file('tar.gz'), tempFolder(t)), /kind/);
  const folder = tempFolder(t), long = `${'d'.repeat(60)}/${'n'.repeat(80)}`;
  unpack(gz(tar('x', 'L', '', `${long}\0`), tar('short', '0', '', 'one'), tar('x', 'K', '', `${long}\0`), tar('again', '1', 'short'), tar('ü.txt', '0', '', 'two')), file('tar.gz'), folder);
  assert.deepEqual(filesIn(folder).map(f => path.relative(folder, f).split(path.sep).join('/')).sort(), ['in/again', `in/${long}`, 'in/ü.txt'].sort());
  assert.equal(fs.readFileSync(path.join(folder, 'in', 'again'), 'utf8'), 'one');
});

test('T1-28 each file of an engine stands on one line, because install.sh reads the runtime so', () => {
  const text = fs.readFileSync(path.join(root, 'engines', 'engines.json'), 'utf8');
  assert.equal(text, require('../engines/renew.js').write(JSON.parse(text).engines));
});
