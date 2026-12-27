'use strict';
// R2-35: a project states a waiting time for new versions and which parts may run install scripts. `wz doctor` reports where this is missing
// or not possible. An urgent repair may skip it with the owner's yes. That Wizzed's own scanners wait too, T1-28 tests.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { registry } = require('./fake-registry.js');

const LIST = 'package-lock.json', FILE = '.wizzed/intake.json';
const list = parts => JSON.stringify({ kind: 'npm', parts });
// A program that shows a line of settings.txt, as a package manager shows its setting.
const shows = name => [process.execPath, '-e', `console.log(require('fs').readFileSync('settings.txt','utf8').split('\\n').find(l=>l.startsWith('${name}'))??'undefined')`];
const manager = { name: 'npm', probe: shows('wait'), match: '^wait=3$', scripts: { probe: shows('scripts'), match: '^scripts=none$' } };
const intake = more => JSON.stringify({ schemaVersion: 1, waitDays: 3, managers: [manager], scriptsAllowed: [], licencesAllowed: ['MIT'], exceptions: [], ...more });
const intakeOf = r => (assert.ok(r.data?.results, JSON.stringify(r)), r.data.results.concat(r.data.scans).find(x => x.check === 'wz.intake')), rules = r => intakeOf(r).findings.map(f => `${f.part} ${f.version}: ${f.rule}`);
const ON = 'wait=3\nscripts=none\n', TOMORROW = new Date(Date.now() + 864e5).toISOString().slice(0, 10), YESTERDAY = new Date(Date.now() - 864e5).toISOString().slice(0, 10);

// `rules`: intake.json on the target branch, null = none.
async function project(t, files, { rules: own = {}, target = {} } = {}) {
  const p = await claimed(t, [node('unit', '')], { files, change(profile, at) {
    const all = { 'settings.txt': ON, ...(own && { [FILE]: intake(own) }), ...target };
    for (const [f, text] of Object.entries(all)) { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), text); }
  } });
  const answers = registry(path.join(p.home, 'places.json'));
  return { ...p, answers, final: more => p.final({ ...SESSION, TEST_KNOWN: '[]', ...answers.env, ...more }),
    // Another state of the target branch, as after a merge.
    onTarget(text) { const own = git(p.cwd, 'branch', '--show-current'); git(p.cwd, 'checkout', '-q', 'main'); p.commit({ [FILE]: text }); git(p.cwd, 'checkout', '-q', own); } };
}

describe('T2-35', { concurrency: 2 }, () => {
  test('T2-35 a version published an hour ago is refused, one older than the waiting time is not', async t => {
    const p = await project(t, { [LIST]: list({ fresh: '1.0.0', almost: '1.0.0', old: '1.0.0' }) });
    p.answers.part('fresh', '1.0.0', { hours: 1.1 }); p.answers.part('almost', '1.0.0', { hours: 71 }); p.answers.part('old', '1.0.0', { hours: 73 });
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, intakeOf(r).result], [1, false, 'careful', 'failed'], JSON.stringify(r.errors));
    assert.deepEqual(rules(r), ['almost 1.0.0: waiting', 'fresh 1.0.0: waiting']);
    assert.match(intakeOf(r).findings[1].message, /^fresh 1\.0\.0: published 1 hour ago, the project waits 3 days$/);
    assert.ok(r.errors.some(e => /fresh 1\.0\.0: published 1 hour ago/.test(e.message)), JSON.stringify(r.errors));
    // The log holds the entries that the owner can take over.
    const ready = fs.readFileSync(intakeOf(r).log, 'utf8').split('\n').filter(l => l.startsWith('  {')).map(l => JSON.parse(l));
    assert.deepEqual(ready.map(e => [e.part, e.version, e.reason]), [['almost', '1.0.0', ''], ['fresh', '1.0.0', '']]);
  });

  test('T2-35 an urgent repair with the yes of the owner is accepted: this version, until that day, and only from the target branch', async t => {
    const yes = more => ({ exceptions: [{ part: 'fresh', version: '1.0.1', reason: 'Repairs a serious weakness', until: TOMORROW, ...more }] }), files = { [LIST]: list({ fresh: '1.0.1' }) };
    const [p, inside] = await Promise.all([project(t, files), project(t, { ...files, [FILE]: intake(yes()) })]);
    for (const x of [p, inside]) x.answers.part('fresh', '1.0.1', { hours: 1 });
    const own = await inside.final();
    assert.deepEqual([own.exitCode, rules(own)], [1, ['fresh 1.0.1: waiting']], 'an exception inside the change does not count');
    p.onTarget(intake(yes({ version: '1.0.0' }))); assert.deepEqual(rules(await p.final()), ['fresh 1.0.1: waiting'], 'another version');
    p.onTarget(intake(yes({ until: YESTERDAY })));
    const ended = await p.final();
    assert.deepEqual(rules(ended), ['fresh 1.0.1: waiting']);
    assert.ok(intakeOf(ended).findings[0].message.endsWith(`The exception ended on ${YESTERDAY}`));
    p.onTarget(intake(yes()));
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, intakeOf(r).result, rules(r)], [0, true, 'passed', []], JSON.stringify(r.errors));
    assert.deepEqual(intakeOf(r).parts.map(x => [x.name, x.exception]), [['fresh', 'Repairs a serious weakness']]);
    assert.ok(intakeOf(r).notes.some(n => n.startsWith(`fresh 1.0.1: accepted by the owner until ${TOMORROW} (Repairs a serious weakness)`)));
    // Evidence made under other rules does not count any more.
    p.onTarget(intake());
    const later = await p.status();
    assert.deepEqual([later.data.ready, later.data.checks.find(x => x.check === 'wz.intake')?.state], [false, 'outdated'], JSON.stringify(later.data));
  });

  test('T2-35 a part with an install script needs its name on the list', async t => {
    const p = await project(t, { [LIST]: list({ runs: '1.0.0', named: '1.0.0', older: '1.0.0' }) }, { rules: { scriptsAllowed: ['named'] } });
    p.answers.part('runs', '1.0.0', { hasInstallScript: true }); p.answers.part('named', '1.0.0', { hasInstallScript: true }); p.answers.part('older', '1.0.0', { scripts: { postinstall: 'x' } });
    assert.deepEqual(rules(await p.final()), ['older 1.0.0: scripts', 'runs 1.0.0: scripts']);
  });

  test('T2-35 a commit that switches the setting off is not ready, and without the package manager nothing is proven', async t => {
    const p = await project(t, { [LIST]: list({ good: '1.0.0' }), 'settings.txt': 'wait=0\nscripts=none\n' });
    p.answers.part('good', '1.0.0');
    const off = await p.final();
    assert.deepEqual([off.exitCode, intakeOf(off).result], [1, 'failed']);
    assert.match(intakeOf(off).message, /npm: the waiting time is not switched on in this commit/);
    p.commit({ 'settings.txt': 'wait=3\n' });
    assert.match(intakeOf(await p.final()).message, /npm: the rule for install scripts is not switched on/);
    p.commit({ 'settings.txt': ON });
    p.onTarget(intake({ managers: [{ name: 'gone', probe: ['no-such-program-wz'], match: 'x' }] }));
    const gone = await p.final();
    assert.deepEqual([gone.exitCode, gone.data.ready, intakeOf(gone).result, intakeOf(gone).reason], [4, false, 'not_run', 'missing_need: gone']);
  });

  test('T2-35 doctor reports a package manager without the setting, one that the file does not name, and a setting that is off', async t => {
    const codes = async p => { const r = await p.wz(['doctor']), of = (list, x) => list.filter(e => /INTAKE|WAITING|SCRIPTS/.test(e.code)).map(e => `${x} ${e.code} ${e.code === 'NO_INTAKE' ? '' : e.message.match(/\b(npm|yarn|go|cargo|mix\.lock)\b/)?.[0]}`); return [...of(r.errors, 'error'), ...of(r.warnings, 'warning')].sort(); };
    const lists = { [LIST]: list({}), 'yarn.lock': list({}), 'a/go.mod': list({}), 'b/Cargo.lock': list({}), 'c/mix.lock': list({}) }, some = { target: lists };
    const [none, partly, off, good, nothing] = await Promise.all([project(t, { 'src.txt': 'x' }, { ...some, rules: null }), project(t, { 'src.txt': 'x' }, { ...some, rules: { managers: [{ ...manager, scripts: undefined }] } }),
      project(t, { 'src.txt': 'x' }, { target: { [LIST]: list({}), 'settings.txt': 'x\n' } }), project(t, { 'src.txt': 'x' }, { target: { [LIST]: list({}) } }), project(t, { 'src.txt': 'x' }, { rules: null })].map(async x => codes(await x)));
    const impossible = ['warning SCRIPTS_NOT_POSSIBLE cargo', 'warning WAITING_NOT_POSSIBLE go', 'warning WAITING_NOT_POSSIBLE mix.lock'];
    assert.deepEqual(none, ['error NO_INTAKE ', ...impossible].sort());
    assert.deepEqual(partly, ['error SCRIPTS_MISSING npm', 'error WAITING_MISSING cargo', 'error WAITING_MISSING yarn', ...impossible].sort());
    assert.deepEqual(off, ['error SCRIPTS_OFF npm', 'error WAITING_OFF npm']);
    assert.deepEqual([good, nothing], [[], []], 'nothing to say with everything in order, or without lists');
  });

  test('T2-35 without rules the final check says so and stops nothing', async t => {
    const p = await project(t, { [LIST]: list({ good: '1.0.0' }) }, { rules: null }), r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, intakeOf(r), r.warnings.map(w => w.code).filter(c => c === 'NO_INTAKE')], [0, true, undefined, ['NO_INTAKE']], JSON.stringify(r.errors));
    // The first rules are read in the change that brings them. They count after the merge.
    p.commit({ [FILE]: '{ "schemaVersion": 1 }' });
    const broken = await p.final();
    assert.deepEqual([broken.exitCode, intakeOf(broken).result], [1, 'failed']);
    p.commit({ [FILE]: intake() });
    assert.equal(intakeOf(await p.final()).result, 'passed');
  });
});
