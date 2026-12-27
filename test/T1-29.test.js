'use strict';
// R1-29: an engine changes only with a release, enters only after the waiting time and if it finds as much as before,
// a published serious weakness is named, and the release before comes back with its engines and without network.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root, tempFolder, wz } = require('./helpers.js');
const { entry, maker, release, install, shell, bin } = require('./sample-release.js');
const engines = require('../core/engines.js');
const { objections, renew } = require('../engines/renew.js');

test('T1-29 every engine of this release waited, has its licence text and its planted cases', () => {
  const folder = path.join(root, 'engines'), { engines: list } = engines.list();
  assert.ok(list.some(e => e.id === engines.RUNTIME));
  for (const e of list) {
    assert.deepEqual(objections(e, undefined, fs.readdirSync(path.join(folder, 'licences'))), [], e.id);
    assert.equal(typeof require(path.join(folder, 'cases', `${e.id}.js`)).find, 'function');
    if (!e.onlyFor) assert.deepEqual(Object.keys(e.sums).sort(), ['linux-x64', 'windows-x64'], e.id);
  }
});

test('T1-29 a new version enters only after waiting, with its changes and licence read, and if it finds as much as the old one', async t => {
  const home = tempFolder(t), from = await maker(t), before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  t.after(() => { for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  const get = version => engines.list(release(t, from, { tool: version })).engines[1], old = get('1.0');
  const next = more => { const { sums, ...e } = get('2.0'); return { ...e, changesRead: 'Release notes of 2.0: only repairs', ...more }; };
  const folder = tempFolder(t), cases = lines => { fs.mkdirSync(path.join(folder, 'cases'), { recursive: true }); fs.writeFileSync(path.join(folder, 'cases', 'tool.js'), `module.exports = { find: run => { const a = run(['x']); return ${lines}; } };`); delete require.cache[path.join(folder, 'cases', 'tool.js')]; };
  fs.mkdirSync(path.join(folder, 'licences')); fs.writeFileSync(path.join(folder, 'licences', 'runtime.txt'), 'x');
  const attempt = more => renew(next(more), { list: [old], folder });

  cases("a.includes('1.0') ? ['a', 'b'] : ['a', 'c']");
  assert.deepEqual((await attempt()).refused, ['1.0 finds this and 2.0 does not: b']);
  assert.match((await attempt({ readOn: '2026-12-03' })).refused.join(), /only 2 days/);
  assert.match((await attempt({ changesRead: undefined })).refused.join(), /what changed/);
  assert.match((await attempt({ licence: 'AGPL-3.0' })).refused.join(), /licence changed from MIT to AGPL-3\.0/);
  assert.match((await attempt({ licenceFile: 'licences/none.txt' })).refused.join(), /is missing/);
  cases("a.includes('1.0') ? ['a', 'b'] : ['a', 'b', 'c']");
  const good = await attempt({ readOn: '2026-12-03', urgent: 'Yes of the owner of 3 December: closes a hole' });
  assert.deepEqual(good.found, ['a', 'b', 'c']);
  assert.deepEqual(good.entry.sums, get('2.0').sums);
  cases("run(['note']) === '' && ['a', 'b']");
  assert.match((await attempt()).refused.join(), /changes files in its own folder/);
});

test('T1-29 wz doctor names an engine with a published serious weakness, and says when it could not look', t => {
  const home = tempFolder(t), files = [{ ...entry().files[0], part: { ecosystem: 'Any', name: 'part-a', version: '1.0' } }];
  const doctor = known => { const r = wz(['doctor', '--json'], { cwd: home, home, before: ['--require', path.join(__dirname, 'fake-engines.js')],
    env: { TEST_ENGINES: JSON.stringify({ schemaVersion: 1, engines: [entry({ files })] }), ...(known && { TEST_WEAKNESSES: JSON.stringify(known) }) } }); return { ...JSON.parse(r.stdout), exitCode: r.exitCode }; };
  const of = (id, severity, more) => ({ id, of: 'part-a', summary: 'planted', database_specific: { severity }, ...more });
  const weak = r => r.errors.filter(e => e.code === 'ENGINE_WEAKNESS').map(e => e.message);
  const serious = doctor([of('X-1', 'HIGH'), of('X-2', undefined, { aliases: ['X-1'] }), of('X-3', 'LOW'), of('X-4', 'CRITICAL', { withdrawn: '2026-01-01' }), of('MAL-5')]);
  assert.equal(serious.exitCode, 1);
  assert.equal(weak(serious).length, 2);
  assert.match(weak(serious).join(), /"tool" holds part-a 1\.0 .*X-1 \(high\)/);
  assert.match(weak(serious).join(), /MAL-5/);
  assert.match(serious.warnings.map(w => w.message).join(), /X-3 \(low\)/);
  assert.deepEqual(weak(doctor([])), []);
  const blind = doctor();
  assert.ok(blind.errors.some(e => e.code === 'WEAKNESSES_UNKNOWN'));
  assert.equal(blind.data.engines[0].weaknesses, null, 'not looked at is never "none"');
});

test('T1-29 an engine that is only for another system is not missed here, if its entry says why', async t => {
  const home = tempFolder(t), from = await maker(t), other = engines.system === 'linux-x64' ? 'windows-x64' : 'linux-x64';
  const foreign = more => list => { const { sums, start, files, ...tool } = list[1]; list.push({ ...tool, id: 'foreign', files: files.map(f => ({ ...f, system: other })), start: { [other]: ['x'] }, sums: { [other]: Object.values(sums)[0] }, ...more }); };
  const bad = await install(release(t, from, { change: foreign() }), home);
  assert.match(bad.value.errors.map(e => e.message).join(), /foreign .*has no files for/);
  const good = await install(release(t, from, { change: foreign({ onlyFor: 'programs of another system' }) }), home);
  assert.equal(good.exitCode, 0, good.stdout + good.stderr);
  const doctor = await shell(bin(home, 'wz'), ['doctor', '--json'], { home }), of = x => JSON.stringify(x).includes('foreign');
  assert.equal(doctor.value.data.engines.find(e => e.id === 'foreign').state, 'unsupported');
  assert.ok(!of(doctor.value.errors), JSON.stringify(doctor.value.errors));
});

test('T1-29 back to the release before with its engines, without network', async t => {
  const home = tempFolder(t), from = await maker(t), tool = v => path.join(home, '.wizzed', 'engines', 'tool', v);
  const go = r => { assert.equal(r.exitCode, 0, r.stdout + r.stderr); return r.value.data; };
  go(await install(release(t, from, { version: '1.0.0', tool: '1.0' }), home));
  assert.equal((await shell(bin(home, 'wz-install'), ['--back', '--json'], { home })).exitCode, 3, 'there is nothing before');
  assert.equal(go(await install(release(t, from, { version: '2.0.0', tool: '2.0' }), home)).previous, '1.0.0');
  const third = release(t, from, { version: '3.0.0', tool: '3.0' });
  await from.close();
  // Also with a damaged engine: it is built again from the kept files.
  fs.appendFileSync(path.join(tool('1.0'), 'lib', 'tool.js'), '//');
  const back = go(await shell(bin(home, 'wz-install'), ['--back', '--json'], { home }));
  assert.deepEqual([back.version, back.previous, back.engines[1].version], ['1.0.0', '2.0.0', '1.0']);
  assert.equal((await shell(bin(home, 'wz'), ['--version'], { home })).stdout.trim(), 'wz 1.0.0');
  const ask = async version => { const e = require('child_process').spawnSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(home, '.wizzed', 'app', version, 'core', 'engines.js'))}).command(['wz:tool', 'x'], process.env).then(c => process.stdout.write(require('child_process').execFileSync(c.words[0], c.words.slice(1), { env: c.env })))`], { env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8' }); return e.stdout.trim() || e.stderr; };
  assert.equal(await ask('1.0.0'), 'answer of 1.0');
  go(await shell(bin(home, 'wz-install'), ['--back', '--json'], { home }));
  assert.equal(await ask('2.0.0'), 'answer of 2.0');
  // A third release: only the present one and the one before stay.
  const share = tempFolder(t); for (const [n, d] of Object.entries(from.files)) fs.writeFileSync(path.join(share, n.slice(1)), d);
  go(await install(third, home, ['--from', share]));
  assert.deepEqual(['1.0', '2.0', '3.0'].map(v => fs.existsSync(tool(v))), [false, true, true]);
  assert.deepEqual(fs.readdirSync(path.join(home, '.wizzed', 'app')).sort(), ['2.0.0', '3.0.0', 'releases.json']);
});
