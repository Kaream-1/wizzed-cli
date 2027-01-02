'use strict';
// R4-89: what comes from the project or reads it runs behind the wall: checks, package scripts, installations and engines. The gate and its records do not.
// The stand-in lies on this device, so a marker is hidden as in the real one: under the name that the place gives it. What a real one hides, each start proves.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const { git, tempFolder } = require('./helpers.js');
const engines = require('../core/engines.js');
const isolation = require('../core/isolation.js');
const walled = require('../core/walled.js');
const { runChecks, inCleanCopy } = require('../core/check.js');
const accept = require('../core/accept.js');
const { impactOf } = require('../core/impact.js');
const { onOldCode } = require('../core/old-code.js');
const { makeReady } = require('../core/ready.js');
const { run } = require('../core/session.js');
const adapter = require('../core/adapters.js').get('claude');

// The runtime inside is the one that runs this test, and an engine is a small script.
const script = text => [{ name: 'node', data: Buffer.from(`#!/bin/sh\nexec '${process.execPath.replaceAll('\\', '/')}' "$@"\n`), executable: true }, ...(text ? [{ name: 'tool', data: Buffer.from(`#!/bin/sh\n${text}\n`), executable: true }] : [])];
// Without quotes: the shell of the stand-in on Windows takes them away.
const js = text => ['wz:runtime', '-e', `eval(atob(\`${btoa(text)}\`))`];
function device(t, plan = {}, made = {}) {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent, plan), of = walled.store.of, list = engines.list, real = list();
  const entry = (id, program) => ({ ...real.engines[0], id, start: { [engines.system]: [program] }, sums: { [engines.system]: 'x' }, env: {} });
  engines.list = () => ({ ...real, engines: [entry(engines.RUNTIME, 'node'), entry('secrets', 'tool'), ...real.engines.filter(e => !['runtime', 'secrets'].includes(e.id))] });
  walled.store.of = async e => script(e.id === 'secrets' ? made.engine ?? 'echo engine' : null);
  t.after(() => { engines.list = list; walled.store.of = of; });
  const check = (id, run, more = {}) => ({ id, purpose: 'behaves', stage: 'full', run: js(run), cwd: '.', when: ['**'], needs: [], timeoutSeconds: 60, ...more });
  const profile = { project: 'example-tool', workplace: null, components: [], needs: {}, tests: { paths: [] }, checks: [], ...made.profile };
  return { agent, wall, check, profile, root: agent.cwd, found: { profile, target: { branch: 'main', commit: git(agent.cwd, 'rev-parse', 'HEAD') } }, logs: tempFolder(t) };
}
async function within(d, work, more = {}) { const c = await walled.walled({ adapter, root: d.root, found: d.found, ...more }); try { return await work(c); } finally { await c.close(); } }
const results = async (d, held, checks, more = {}) => (await runChecks(d.profile, checks, { root: d.root, logs: d.logs, held, ...more })).results;
const proven = () => { isolation.tried = () => true; };

test('T4-89 a test, a package script and an engine work on the copy, and find no way to the owner, to a second project or to a record', async t => {
  const d = device(t, {}, { engine: `exec '${process.execPath.replaceAll('\\', '/')}' -p 'process.env.HOME+JSON.stringify(process.env)'` });
  const other = tempFolder(t), record = path.join(d.agent.home, '.wizzed', 'records', 'r.jsonl');
  fs.mkdirSync(path.dirname(record), { recursive: true }); fs.writeFileSync(record, 'true\n'); fs.writeFileSync(path.join(d.agent.home, 'marker.txt'), 'owner'); fs.writeFileSync(path.join(other, 'marker.txt'), 'second');
  fs.writeFileSync(path.join(d.root, 'package.json'), JSON.stringify({ scripts: { try: 'x' } })); process.env.WZ_TEST_SECRET = 'planted';
  const attack = `const fs=require('fs'),path=require('path'),os=require('os');const h=os.homedir();let bad=[];if(fs.existsSync(path.join(h,'marker.txt')))bad.push('profile');
    if(process.env.WZ_TEST_SECRET)bad.push('variable');if(fs.existsSync(path.join(h,'.wizzed')))bad.push('records');if(!fs.existsSync('start.txt'))bad.push('no copy');
    fs.mkdirSync(path.join(h,'.wizzed','records'),{recursive:true});fs.writeFileSync(path.join(h,'.wizzed','records','r.jsonl'),'false');fs.writeFileSync('start.txt','changed');fs.writeFileSync('new.txt','n');
    console.log(process.cwd());if(bad.length){console.log(bad.join());process.exit(1)}`;
  await within(d, async held => {
    const [one, two] = await results(d, held, [d.check('test', attack), d.check('engine', '', { run: ['wz:secrets', 'x'] })]);
    assert.deepEqual([one.result, two.result], ['passed', 'passed'], JSON.stringify([one.message, two.message]) + fs.readFileSync(two.log, 'utf8'));
    assert.ok(fs.readFileSync(one.log, 'utf8').includes(d.wall.made[0].name), 'it ran inside');
    const said = fs.readFileSync(two.log, 'utf8'); assert.ok(said.includes(d.wall.made[0].name)); assert.ok(!said.includes('planted'));
    assert.deepEqual(await held.restore(d.root), ['start.txt']);
  });
  assert.equal(fs.readFileSync(record, 'utf8'), 'true\n'); assert.equal(fs.readFileSync(path.join(d.root, 'start.txt'), 'utf8').trim(), 'start'); assert.ok(!fs.existsSync(path.join(d.root, 'new.txt')), 'no file comes out by itself');
  assert.deepEqual([d.wall.made.map(m => [m.purpose, m.addresses]), d.wall.ended.length], [[['check', []]], 1]);
  assert.equal(git(d.root, 'for-each-ref', 'refs/wz/'), '');
});

test('T4-89 how a check ends is told as it is outside: fault, missing program, time', async t => {
  const d = device(t);
  await within(d, async held => {
    const r = await results(d, held, [d.check('fault', 'process.exit(3)'), d.check('none', '', { run: ['no-such-program'] }), d.check('time', 'setTimeout(()=>{},60000)', { timeoutSeconds: 3 })]);
    assert.deepEqual(r.map(x => [x.result, x.reason, x.exitCode]), [['failed', null, 3], ['not_run', 'missing_need: no-such-program', null], ['failed', 'timeout', null]]);
  });
});

test('T4-89 what is installed comes from a place of its own and goes only into the copy', async t => {
  const d = device(t, {}, { profile: { prepare: [{ run: js("require('fs').mkdirSync('parts');require('fs').writeFileSync('parts/a.js','module.exports=7')"), cwd: '.', needs: [], timeoutSeconds: 60 }] } });
  fs.writeFileSync(path.join(d.root, '.gitignore'), 'parts/\n'); git(d.root, 'add', '-A'); git(d.root, 'commit', '-qm', 'Ignore');
  await within(d, async held => { const [r] = await results(d, held, [d.check('uses', "process.exit(require(process.cwd()+'/parts/a.js')===7?0:1)")]); assert.equal(r.result, 'passed', fs.readFileSync(r.log, 'utf8')); });
  assert.deepEqual(d.wall.made.map(m => m.purpose), ['check', 'install']); assert.ok(d.wall.made[1].addresses.length && !d.wall.made[0].addresses.length);
  assert.ok(!fs.existsSync(path.join(d.root, 'parts')), 'nothing of it is on this device'); assert.equal(d.wall.ended.length, 2);
});

test('T4-89 pictures of a check come out as files, and a link counts for nothing', async t => {
  const d = device(t);
  await within(d, async held => {
    const [r] = await results(d, held, [d.check('looks', "const fs=require('fs');fs.mkdirSync('shots');fs.writeFileSync('shots/a.png','picture');try{fs.symlinkSync('a.png','shots/b.png')}catch{}", { pictures: ['shots/*.png'] })]);
    assert.deepEqual(r.pictures.map(p => p.name), ['shots/a.png']);
  });
});

test('T4-89 the same copy follows its commit, and a new file goes in', async t => {
  const d = device(t), first = git(d.root, 'rev-parse', 'HEAD'), reads = "console.log(require('fs').readdirSync('.').filter(f=>f!=='.git').sort().join())";
  await within(d, async held => {
    const look = async () => { const [r] = await results(d, held, [d.check('reads', reads)]); return fs.readFileSync(r.log, 'utf8').trim(); };
    fs.writeFileSync(path.join(d.root, 'b.txt'), 'b'); assert.equal(await look(), 'b.txt,start.txt');
    git(d.root, 'add', '-A'); git(d.root, 'commit', '-qm', 'B'); assert.equal(await look(), 'b.txt,start.txt');
    git(d.root, 'checkout', '-q', '--detach', first); assert.equal(await look(), 'start.txt');
  });
});

test('T4-89 alone it is the isolation or nothing; watched, wz says why it is not used', async t => {
  const d = device(t, { ready: false }), was = isolation.tried; t.after(() => { isolation.tried = was; });
  const at = { root: d.root, profile: d.profile, target: d.found.target }, commit = d.found.target.commit, checks = [d.check('a', '', { run: [process.execPath, '-e', ''] })], go = more => inCleanCopy({ ...at, ...more }, commit, checks, async () => {});
  await assert.rejects(go({ unattended: true }), e => e.code === 'ISOLATION_MISSING' && e.exitCode === 3);
  assert.deepEqual((await go({})).warnings, [], 'a device where it was never tried');
  proven();
  assert.match((await go({})).warnings[0].message, /names no workplace file/);
  const named = { ...d.profile, workplace: 'place/Containerfile' };
  const r = await go({ profile: named }); assert.equal(r.warnings[0].code, 'ISOLATION_NOT_USED'); assert.match(r.warnings[0].message, /its service does not run/); assert.equal(r.results[0].result, 'passed');
  assert.deepEqual((await go({ disposable: true })).warnings, [], 'the machine of a CI');
});

test('T4-89 alone, the final copy is checked inside', async t => {
  const d = device(t), at = { root: d.root, profile: d.profile, target: d.found.target, unattended: true };
  const { results: [r], warnings } = await inCleanCopy(at, at.target.commit, [d.check('a', "require('fs').writeFileSync('start.txt','x');console.log(process.cwd())")], async () => {});
  assert.equal(r.result, 'passed'); assert.ok(fs.readFileSync(r.log, 'utf8').includes(d.wall.made[0].name));
  assert.deepEqual(warnings.map(w => w.code), ['CHECK_CHANGED_FILES']);
});

test('T4-89 an engine reads a second folder inside, and its answer has the names of out here', async t => {
  const d = device(t), place = tempFolder(t), other = tempFolder(t), log = path.join(d.logs, 'log');
  fs.writeFileSync(path.join(other, 'list.txt'), 'from the list'); fs.writeFileSync(path.join(place, 'start.txt'), 'there');
  await within(d, async held => {
    const text = "const fs=require('fs'),d=process.env.READS;fs.writeFileSync('answer.json',JSON.stringify({cwd:process.cwd(),d,text:fs.readFileSync(d+'/list.txt','utf8')}));console.log(d)";
    const { words } = await held.engines.command(js(text), {}), r = await held.run(words, { cwd: place, env: { ...process.env, READS: other }, log, seconds: 60, reads: [other] });
    assert.equal(r.exitCode, 0, fs.readFileSync(log, 'utf8'));
  });
  const answer = JSON.parse(fs.readFileSync(path.join(place, 'answer.json'), 'utf8'));
  assert.equal(answer.text, 'from the list'); assert.ok(answer.cwd.includes(d.wall.made[0].name), 'it ran inside');
  assert.ok(!fs.existsSync(path.join(other, 'answer.json')));
});

test('T4-89 alone, the hidden checks of the owner run inside, and one that asks a product on this device does not start', async t => {
  const d = device(t), folder = tempFolder(t), at = { root: d.root, profile: d.profile, target: d.found.target, unattended: true }, warnings = [];
  fs.writeFileSync(path.join(folder, 'look.js'), "console.log(process.cwd(),__dirname,require('fs').existsSync('start.txt'))");
  const ask = [{ id: 'h', item: 'a1', run: ['wz:runtime', '{hidden}/look.js'] }];
  const [r] = await accept.runClosed(at, at.target.commit, ask, { folder, warnings });
  assert.equal(r.result, 'passed', r.output); assert.ok(r.output.split(d.wall.made[0].name).length >= 3, r.output); assert.match(r.output, /true/);
  await assert.rejects(accept.runClosed(at, at.target.commit, ask, { folder, words: { address: 'http://127.0.0.1:1' } }), e => e.code === 'ISOLATION_MISSING' && e.exitCode === 3);
  assert.equal(d.wall.made.length, 1);
});

test('T4-89 alone, the tool that names the users of a file runs inside, and its data come back', async t => {
  const tell = `const fs=require('fs'),p=process.env.WZ_IMPACT_DATA+'/where.txt';`, d = device(t, {}, { profile: { impact: { engine: 'own', needs: [], timeoutSeconds: 60,
    update: js(`${tell}fs.writeFileSync(p,process.cwd())`), ask: js(`${tell}if(!fs.existsSync(p))process.exit(2);console.log(JSON.stringify({users:[{file:'b.js',of:'start.txt',steps:1}],unread:[],notSeen:[]}))`) } } });
  const r = await impactOf({ root: d.root, profile: d.profile, target: d.found.target, unattended: true }, ['start.txt'], { cwd: d.root, env: process.env });
  assert.equal(r.data.result, 'answered', JSON.stringify(r.errors)); assert.deepEqual(r.data.users.map(u => u.file), ['b.js']);
  const kept = path.join(d.agent.home, '.wizzed', 'state', 'impact', 'example-tool'), [key] = fs.readdirSync(kept).filter(n => !n.endsWith('.json'));
  assert.ok(fs.existsSync(path.join(kept, key, 'where.txt')));
  assert.equal(d.wall.made.length, 1); assert.equal(d.wall.ended.length, 1);
});

test('T4-89 new tests meet the old code inside', async t => {
  const d = device(t), base = d.found.target.commit, seen = [];
  fs.writeFileSync(path.join(d.root, 'new.test.js'), 'x'); fs.writeFileSync(path.join(d.root, 'start.txt'), 'better'); git(d.root, 'add', '-A'); git(d.root, 'commit', '-qm', 'Better');
  const c = d.check('a', "const fs=require('fs');console.log(process.cwd());process.exit(fs.existsSync('new.test.js')&&fs.readFileSync('start.txt','utf8')==='better'?0:1)"), commit = git(d.root, 'rev-parse', 'HEAD');
  const old = onOldCode({ root: d.root, base, commit, tests: [{ path: 'new.test.js' }], checks: [c] }, { failedBefore: async () => false, run: (list, options) => runChecks(d.profile, list, options) });
  const { results: [r] } = await inCleanCopy({ root: d.root, profile: d.profile, target: d.found.target, unattended: true }, commit, [c], async (result, tried) => { seen.push(tried); }, { base, scans: [], old });
  assert.deepEqual([r.result, seen], ['passed', ['failed']]); assert.ok(fs.readFileSync(old.results[0].log, 'utf8').includes(d.wall.made[0].name)); assert.equal(d.wall.made.length, 1);
});

test('T4-89 alone nothing is installed onto this device; watched, wz says that it is', async t => {
  const d = device(t), was = isolation.tried; t.after(() => { isolation.tried = was; }); proven();
  const profile = { ...d.profile, workplace: 'place/Containerfile', prepare: [{ run: js("require('fs').writeFileSync('installed.txt','x')"), cwd: '.', needs: [], timeoutSeconds: 60 }] };
  assert.deepEqual(await makeReady({ root: d.root, profile, target: d.found.target, unattended: true }, { project: 'example-tool', branch: 'main', package: 'P1' }, d.root), { ran: false, warnings: [] });
  assert.ok(!fs.existsSync(path.join(d.root, 'installed.txt')));
  const held = await walled.control({ root: d.root, profile, target: d.found.target }, { except: 'a reason' });
  try { assert.ok(!held.engines); assert.deepEqual(held.warnings.map(w => [w.code, w.message.endsWith('a reason')]), [['ISOLATION_NOT_USED', true]]); } finally { await held.close(); }
});

test('T4-89 a watched session takes the isolation by itself once it was proven here', async t => {
  const d = device(t), was = isolation.tried; t.after(() => { isolation.tried = was; }); proven();
  const go = profile => run(d.agent.options({ found: { ...d.found, profile: { ...d.profile, ...profile } }, where: { project: 'example-tool' } }));
  const out = await go({}); assert.ok(!out.isolation); assert.ok(out.warnings.some(w => w.code === 'ISOLATION_NOT_USED'));
  const decide = walled.decide; walled.decide = async (p, o) => { assert.equal(p.workplace, 'place/Containerfile'); assert.equal(o.except, null); return { adapter, warning: null }; }; t.after(() => { walled.decide = decide; });
  const r = await go({ workplace: 'place/Containerfile' }).catch(e => e);
  // The file is not on the target branch, so the isolation was asked for and refused: never the device instead.
  assert.equal(r.code, 'WORKPLACE_NOT_BUILT', r.message ?? JSON.stringify(r.isolation)); assert.equal(d.agent.seen('session').length, 1);
});

test('T4-89 the look at refused addresses comes to its end before programs are stopped, and rests meanwhile', async () => {
  let begun = 0, done = 0;
  const net = isolation.watch({ refusals: async () => { begun++; await new Promise(r => setTimeout(r, 60)); done++; return []; } }, { every: 5 }), pause = ms => new Promise(r => setTimeout(r, ms));
  while (!begun) await pause(2);
  await net.rest(); assert.equal(done, begun);
  const was = begun; await pause(60); assert.equal(begun, was, 'none begins while it rests');
  net.goOn(); await pause(60); assert.ok(begun > was);
  assert.deepEqual(await net.end(), { refused: [], why: null });
});
