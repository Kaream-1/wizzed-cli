'use strict';
// R2-36: a new part or a copied component is compared with the permitted licences. Its source, version and licence are recorded. An unknown or
// limited licence, or a part that nobody cares for, is a finding for the owner, never a silent yes.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const { git, tempFolder } = require('./helpers.js');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { registry, MIT, COMMONS } = require('./fake-registry.js');
const { permitted } = require('../core/intake.js');
const { places, direct } = require('../engines/lists.js');
const { beside, named } = require('../engines/named.js');
const { nameOf } = require('../engines/licence-texts.js');
const { lostProof, movedProof, placeInNpm, placeInPyPI, versionsOf } = require('../engines/registries.js');
const { REAL, look: lookAt } = require('../engines/cases/provenance.js');
const { real } = require('./real-engines.js');
const { resembled, resembles } = require('../engines/much-used.js');
const { semver, python } = require('../engines/versions.js');

const LIST = 'package-lock.json', FILE = '.wizzed/intake.json', RECORD = 'third-party.json', MONTH = 24 * 31;
const list = (parts, more) => JSON.stringify({ kind: 'npm', parts, ...more });
// A list that says which parts the project names itself.
const naming = (names, parts) => list(parts, { packages: { '': { dependencies: Object.fromEntries(names.map(n => [n, '1'])) } } });
const intake = more => JSON.stringify({ schemaVersion: 1, waitDays: 0, managers: [], scriptsAllowed: [], licencesAllowed: ['MIT', 'Apache-2.0'], exceptions: [], ...more });
const copied = (...parts) => JSON.stringify({ schemaVersion: 1, parts: parts.map(p => ({ name: 'thing', source: 'https://github.com/some/thing', version: '1.0', licence: 'MIT', paths: ['src/thing/**'], date: '2026-12-25', ...p })) });
const intakeOf = r => (assert.ok(r.data?.results, JSON.stringify(r)), r.data.results.concat(r.data.scans).find(x => x.check === 'wz.intake')), found = r => intakeOf(r).findings.map(f => [f.part, f.rule]);

async function project(t, files, target = { [FILE]: intake() }) {
  const p = await claimed(t, [node('unit', '')], { files, change(profile, at) { for (const [f, text] of Object.entries(target)) { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), text); } } });
  const answers = registry(path.join(p.home, 'places.json')), asked = path.join(p.home, 'asked');
  return { ...p, answers, final: more => p.final({ ...SESSION, TEST_KNOWN: '[]', TEST_ASKED: asked, ...answers.env, ...more }),
    asked() { const all = fs.existsSync(asked) ? fs.readFileSync(asked, 'utf8').trim().split('\n').filter(a => !a.includes('osv-vulnerabilities')) : []; fs.rmSync(asked, { force: true }); return all; } };
}

describe('T2-36', { concurrency: 2 }, () => {
  test('T2-36 one MIT package, one with the Commons Clause, one copied component without a source, one unmaintained', async t => {
    const p = await project(t, { [LIST]: list({ good: '1.0.0', clause: '1.0.0', left: '1.0.0' }), [RECORD]: copied({ source: null }), 'src/thing/a.js': 'x\n' });
    p.answers.part('good', '1.0.0'); p.answers.part('clause', '1.0.0', { text: COMMONS }); p.answers.part('left', '1.0.0', { deprecated: 'Nobody works on this' });
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, intakeOf(r).result], [1, false, 'careful', 'failed'], JSON.stringify(r.errors));
    assert.deepEqual(found(r), [['clause', 'licence'], ['left', 'care'], ['thing', 'source']]);
    assert.deepEqual(intakeOf(r).findings.map(f => f.message), ['clause 1.0.0: its use is limited: "commons clause" stands in package/LICENSE', 'left 1.0.0: deprecated: Nobody works on this', 'thing 1.0: its source is not known']);
    // Source, version and licence of every new part are in the evidence.
    const record = p.allRecords().filter(f => f.includes('-wz.intake')).map(f => JSON.parse(fs.readFileSync(f, 'utf8')))[0];
    assert.deepEqual(record.parts.map(x => [x.kind, x.name, x.version, x.source, x.licence]), [['npm', 'clause', '1.0.0', 'https://registry.npmjs.org/clause/-/clause-1.0.0.tgz', 'MIT'],
      ['npm', 'good', '1.0.0', 'https://registry.npmjs.org/good/-/good-1.0.0.tgz', 'MIT'], ['npm', 'left', '1.0.0', 'https://registry.npmjs.org/left/-/left-1.0.0.tgz', 'MIT'], ['copied', 'thing', '1.0', null, 'MIT']]);
    assert.ok(record.parts.slice(0, 3).every(x => Date.parse(x.publishedAt)));
    // Taken out, replaced, completed: nothing is left. What the registry said before is not asked again.
    p.asked(); p.answers.code('some/thing');
    p.commit({ [LIST]: list({ good: '1.0.0' }), [RECORD]: copied({}) });
    const clean = await p.final();
    assert.deepEqual([clean.exitCode, clean.data.ready, intakeOf(clean).result], [0, true, 'passed'], JSON.stringify(clean.errors));
    assert.deepEqual(p.asked(), ['https://api.github.com/repos/some/thing']);
  });

  test('T2-36 licences: unknown, not on the list, in the text only, and one of two', async t => {
    const p = await project(t, { [LIST]: list({ none: '1.0.0', gpl: '1.0.0', text: '1.0.0', either: '1.0.0', both: '1.0.0', words: '1.0.0' }) });
    p.answers.part('none', '1.0.0', { licence: null, text: null }); p.answers.part('gpl', '1.0.0', { licence: 'GPL-3.0-only' }); p.answers.part('text', '1.0.0', { licence: null });
    p.answers.part('either', '1.0.0', { licence: '(GPL-2.0-only OR MIT)' }); p.answers.part('both', '1.0.0', { licence: 'MIT AND GPL-2.0-only' }); p.answers.part('words', '1.0.0', { licence: null, text: `${MIT}\nYou may not sell it.\n` });
    const r = await p.final();
    assert.deepEqual(found(r), [['both', 'licence'], ['gpl', 'licence'], ['none', 'licence'], ['words', 'licence']]);
    assert.equal(intakeOf(r).parts.find(x => x.name === 'text').licence, 'MIT');
  });

  test('T2-36 unmaintained: given up, archived, or no change for 24 months in releases and in the code', async t => {
    const p = await project(t, { [LIST]: list({ shelved: '1.0.0', silent: '1.0.0', busy: '1.0.0', newer: '1.0.0' }) }), old = { hours: 25 * MONTH };
    for (const n of ['shelved', 'silent', 'busy']) p.answers.part(n, '1.0.0', { ...old, repository: `git+https://github.com/some/${n}.git` });
    p.answers.part('newer', '1.0.0', { ...old, newest: 24 });
    p.answers.code('some/shelved', { archived: true }); p.answers.code('some/silent', old); p.answers.code('some/busy');
    const r = await p.final();
    assert.deepEqual(found(r), [['shelved', 'care'], ['silent', 'care']]);
    assert.match(intakeOf(r).findings[0].message, /its code was archived/); assert.match(intakeOf(r).findings[1].message, /no change since 20\d\d-\d\d-\d\d; package-lock\.json does not tell whether the project names this part itself, so its age counts$/);
    // The place of code gives no answer: the date of the release counts, that is said, and it is asked again the next time.
    p.commit({ [LIST]: list({ quiet: '1.0.0' }) });
    p.answers.part('quiet', '1.0.0', { ...old, repository: 'https://github.com/some/quiet' }); p.answers.put('https://api.github.com/repos/some/quiet', {}, 403);
    assert.match(intakeOf(await p.final()).findings[0].message, /no change since .* as far as the releases tell \(api\.github\.com answered 403\)/);
    p.answers.code('some/quiet'); p.asked();
    assert.deepEqual([intakeOf(await p.final()).result, p.asked()], ['passed', ['https://api.github.com/repos/some/quiet']]);
  });

  test('T2-36 age alone counts only for a part that the project names itself; archived, withdrawn and given up count for each one', async t => {
    const old = { hours: 25 * MONTH }, before = { [LIST]: naming(['top'], { top: '1.0.0', was: '1.0.0', stays: '1.0.0' }) };
    const p = await project(t, { [LIST]: naming(['top', 'was', 'aged'], { top: '1.0.0', was: '1.0.0', stays: '1.0.0', aged: '1.0.0', deep: '1.0.0', shelved: '1.0.0', given: '1.0.0' }) }, { [FILE]: intake(), ...before });
    for (const n of ['was', 'stays', 'aged', 'deep', 'shelved']) { p.answers.part(n, '1.0.0', { ...old, repository: `https://github.com/some/${n}` }); p.answers.code(`some/${n}`, { ...old, archived: n === 'shelved' }); }
    p.answers.part('given', '1.0.0', { deprecated: 'Use another one' });
    const r = await p.final();
    // "was" only came along before. Now the project names it, so it is looked at again; "stays" is not.
    assert.deepEqual(found(r), [['aged', 'care'], ['given', 'care'], ['shelved', 'care'], ['was', 'care']], JSON.stringify(r.errors));
    assert.deepEqual(intakeOf(r).findings.map(f => f.message.replace(/20\d\d-\d\d-\d\d/, 'then')), ['aged 1.0.0: no change since then', 'given 1.0.0: deprecated: Use another one', 'shelved 1.0.0: its code was archived', 'was 1.0.0: no change since then']);
    assert.deepEqual(intakeOf(r).parts.map(x => x.name), ['aged', 'deep', 'given', 'shelved', 'was']);
    // The same part, now only brought along, is no finding. Nobody can tell whether the code of another one was archived: that is said.
    p.commit({ [LIST]: naming(['top'], { top: '1.0.0', was: '1.0.0', stays: '1.0.0', aged: '1.0.0', quiet: '1.0.0', gone: '1.0.0' }) });
    p.answers.part('quiet', '1.0.0', { ...old, repository: 'https://github.com/some/quiet' }); p.answers.put('https://api.github.com/repos/some/quiet', {}, 403); p.answers.part('gone', '1.0.0', { ...old, repository: null });
    const after = await p.final();
    assert.deepEqual([after.exitCode, intakeOf(after).result, found(after)], [0, 'passed', []], JSON.stringify(after.errors));
    assert.deepEqual(intakeOf(after).notes, ['Whether the code was archived is not known for 2 parts: gone 1.0.0, quiet 1.0.0']);
  });

  test('T2-36 a part from another place, or without a registry, is a finding, and nobody is asked about it', async t => {
    const p = await project(t, { [LIST]: list({ corp: '1.0.0' }, { from: 'https://npm.corp.example/corp/-/corp-1.0.0.tgz' }), 'a/package-lock.json': JSON.stringify({ kind: '', parts: { 'https://github.com/x/y': '1.0.0' } }), 'b/package-lock.json': JSON.stringify({ kind: 'Unheard', parts: { strange: '1.0.0' } }), 'c/package-lock.json': list({ missing: '1.0.0' }) });
    const r = await p.final();
    assert.deepEqual(found(r), [['corp', 'source'], ['https://github.com/x/y', 'source'], ['missing', 'source'], ['strange', 'source']]);
    assert.match(intakeOf(r).findings[0].message, /takes it from npm\.corp\.example, .*nobody was asked/);
    assert.deepEqual(p.asked(), ['https://registry.npmjs.org/missing']);
  });

  test('T2-36 only what is new is compared; without a network, or with a list that cannot be read, nothing is ready', async t => {
    const before = { [LIST]: list({ old: '1.0.0' }), 'vendor/was/a.js': 'x\n' }, p = await project(t, { [LIST]: list({ old: '1.0.0', good: '1.0.0' }) }, { [FILE]: intake(), ...before });
    const away = await p.final({ TEST_PLACES: '' , TEST_KNOWN: '' });
    assert.deepEqual([away.exitCode, away.data.ready, intakeOf(away).result, intakeOf(away).reason], [4, false, 'not_run', 'network_absent']);
    p.answers.part('good', '1.0.0');
    const r = await p.final();
    assert.deepEqual([r.exitCode, intakeOf(r).parts.map(x => x.name)], [0, ['good']], JSON.stringify(r.errors));
    p.commit({ 'a/package-lock.json': '{ broken' });
    const broken = await p.final();
    assert.deepEqual([broken.exitCode, intakeOf(broken).result], [1, 'failed']); assert.match(intakeOf(broken).message, /could not read package-lock\.json/);
  });

  test('T2-36 copied components: without a record, with a limit in their files, with another licence at the source, a broken record', async t => {
    const p = await project(t, { 'vendor/lost/a.js': 'x\n', 'vendor/lost/b.js': 'x\n', 'src/limit/a.js': 'x\n', 'src/limit/LICENSE': COMMONS, 'src/other/a.js': 'x\n',
      [RECORD]: copied({ name: 'limit', source: 'https://example.invalid/limit', paths: ['src/limit/**'] }, { name: 'other', source: 'https://github.com/some/other', paths: ['src/other/**'] }, { name: 'unknown', version: null, licence: null, paths: ['src/unknown/**'] }) });
    p.answers.code('some/other', { licence: 'GPL-3.0' }); p.answers.code('some/thing', { hours: 25 * MONTH });
    const r = await p.final();
    assert.deepEqual(found(r), [['limit', 'licence'], ['other', 'licence'], ['unknown', 'source'], ['unknown', 'source'], ['unknown', 'licence'], ['unknown', 'care'], ['vendor/lost', 'source']]);
    assert.match(intakeOf(r).findings.at(-1).message, /it looks copied \(2 files\), and third-party\.json does not name it/);
    assert.equal(r.data.class.class, 'careful');
    assert.ok(intakeOf(r).notes.some(n => /^limit: whether somebody still cares for it is not known/.test(n)));
    p.commit({ [RECORD]: '{ "schemaVersion": 1 }' });
    const broken = await p.final();
    assert.deepEqual([broken.exitCode, intakeOf(broken).result], [1, 'failed']); assert.match(intakeOf(broken).message, /third-party\.json/);
  });

  test('T2-36 deno.lock: a part that is too new, one from another registry, one of JSR and code from an address', async t => {
    const deno = more => JSON.stringify({ version: '5', workspace: { dependencies: ['npm:good@1', 'npm:fresh@1'] }, ...more }), before = { 'deno.lock': JSON.stringify({ version: '3', packages: { specifiers: {}, npm: { 'was@1.0.0': {} }, jsr: { '@std/was@1.0.0': {} } }, remote: {} }) };
    const same = { 'was@1.0.0': {} }, jsr = { '@std/was@1.0.0': {}, '@std/path@1.1.6': {} }, remote = { 'https://deno.land/std@0.200.0/a.ts': 'aa', 'https://deno.land/std@0.200.0/b.ts': 'bb' };
    const exceptions = ['@std/path:1.1.6', 'deno.land/std:0.200.0'].map(x => ({ part: x.split(':')[0], version: x.split(':')[1], reason: 'read by the owner', until: '2099-12-31' }));
    const p = await project(t, { 'deno.lock': deno({ npm: { ...same, 'good@1.0.0_was@1.0.0': {}, 'fresh@1.0.0': {}, 'corp@1.0.0': { tarball: 'https://npm.corp.example/corp/-/corp-1.0.0.tgz' } }, jsr, remote }) }, { [FILE]: intake({ waitDays: 3 }), ...before });
    p.answers.part('good', '1.0.0', { hours: 73 }); p.answers.part('fresh', '1.0.0', { hours: 1 });
    const r = await p.final();
    assert.deepEqual([r.exitCode, found(r)], [1, [['@std/path', 'source'], ['corp', 'source'], ['deno.land/std', 'source'], ['fresh', 'waiting']]], JSON.stringify(r.errors));
    const [path, corp, std, fresh] = intakeOf(r).findings.map(f => f.message);
    assert.match(path, /^@std\/path 1\.1\.6: wz cannot ask the registry of JSR/); assert.match(corp, /takes it from npm\.corp\.example/); assert.match(std, /comes from no registry/); assert.match(fresh, /published 1 hour ago/);
    assert.deepEqual([...new Set(p.asked().map(a => new URL(a).host))], ['registry.npmjs.org'], 'no other registry is asked');
    assert.deepEqual(intakeOf(r).parts.map(x => [x.kind, x.name]), [['JSR', '@std/path'], ['npm', 'corp'], ['unknown', 'deno.land/std'], ['npm', 'fresh'], ['npm', 'good']]);
    // The owner accepts the two that nobody can judge; the others are gone.
    const branch = git(p.cwd, 'branch', '--show-current');
    git(p.cwd, 'checkout', '-q', 'main'); p.commit({ [FILE]: intake({ waitDays: 3, exceptions }) }); git(p.cwd, 'checkout', '-q', branch);
    p.commit({ 'deno.lock': deno({ npm: { ...same, 'good@1.0.0': {} }, jsr, remote }) });
    const good = await p.final();
    assert.deepEqual([good.exitCode, good.data.ready, intakeOf(good).notes.length], [0, true, 2], JSON.stringify(good.errors));
    p.commit({ 'deno.lock': '{ broken' });
    const broken = await p.final();
    assert.deepEqual([broken.exitCode, intakeOf(broken).result, intakeOf(broken).message], [1, 'failed', 'wz could not read deno.lock: it is no whole JSON']);
  });

  test('T2-36 a new version that lost the proof of origin, and a new name that is almost a much used one', async t => {
    const was = { [LIST]: list({ kept: '1.0.0', lodahs: '1.0.0' }) }, p = await project(t, { [LIST]: list({ kept: '1.1.0', lodahs: '1.1.0', never: '1.0.0', lost: '1.1.0', expresss: '1.0.0', express: '1.0.0' }) }, { [FILE]: intake(), ...was });
    const proof = { attestations: { url: 'https://registry.npmjs.org/-/npm/v1/attestations/x', provenance: {} } };
    for (const [n, v] of [['lodahs', '1.1.0'], ['never', '1.0.0'], ['expresss', '1.0.0'], ['express', '1.0.0']]) p.answers.part(n, v);
    p.answers.part('kept', '1.1.0', { before: { '1.0.0': proof }, proof }); p.answers.part('lost', '1.1.0', { before: { '1.0.0': proof } });
    const r = await p.final();
    // "lodahs" was there before, so its name is not judged again at each new version. "express" is much used itself.
    assert.deepEqual([r.exitCode, found(r)], [1, [['expresss', 'name'], ['lost', 'proof']]], JSON.stringify(r.errors));
    assert.deepEqual(intakeOf(r).findings.map(f => f.message), ['expresss 1.0.0: its name is almost that of express, which is much used, and the project did not have it before. Is it the part that was meant?',
      'lost 1.1.0: the registry has no proof of where it was built, but 1.0.0 had one. Somebody else could have published it']);
    // The owner accepts both, each in this version.
    const branch = git(p.cwd, 'branch', '--show-current'), exceptions = [['expresss', '1.0.0'], ['lost', '1.1.0']].map(([part, version]) => ({ part, version, reason: 'looked at', until: '2099-12-31' }));
    git(p.cwd, 'checkout', '-q', 'main'); p.commit({ [FILE]: intake({ exceptions }) }); git(p.cwd, 'checkout', '-q', branch); p.commit({ 'a.txt': 'x\n' });
    const good = await p.final();
    assert.deepEqual([good.exitCode, intakeOf(good).result, intakeOf(good).notes.length], [0, 'passed', 2], JSON.stringify(good.errors));
  });

  test('T2-36 a proof is lost only against earlier versions, in order and in time, and not if its makers stopped long ago', () => {
    const day = n => new Date(Date.UTC(2026, 0, 1) + n * 24 * 60 * 60 * 1000).toISOString(), all = (...v) => v.map(([version, at, proof = false]) => ({ version, at: day(at), proof }));
    const cases = [
      ['lost', '1.1.0', '1.0.0', ['1.0.0', 0, true], ['1.1.0', 9]],
      ['lost at a new main version', '2.0.0', '1.0.0', ['1.0.0', 0, true], ['2.0.0', 9]],
      ['the newest one before it is named, by number', '1.10.1', '1.10.0', ['1.9.0', 0, true], ['1.10.0', 1, true], ['1.10.1', 9]],
      ['still lost one version later', '1.2.0', '1.0.0', ['1.0.0', 0, true], ['1.1.0', 9], ['1.2.0', 10]],
      ['after a long rest', '1.1.0', '1.0.0', ['1.0.0', 0, true], ['1.1.0', 700]],
      ['has it', '1.1.0', null, ['1.0.0', 0, true], ['1.1.0', 9, true]],
      ['never had one', '1.1.0', null, ['1.0.0', 0], ['1.1.0', 9]],
      ['an old line is repaired', '1.0.1', null, ['1.0.0', 0], ['2.0.0', 5, true], ['1.0.1', 9]],
      ['the proof began later on an old line', '2.0.0', null, ['1.0.0', 0], ['2.0.0', 5], ['1.0.1', 9, true]],
      ['only versions that are tried out had it', '1.0.0', null, ['1.0.0-rc.1', 0, true], ['1.0.0', 9]],
      ['one that is tried out lost it', '1.0.0-rc.10', '1.0.0-rc.9', ['1.0.0-rc.9', 0, true], ['1.0.0-rc.10', 9]],
      ['stopped long ago', '1.2.0', null, ['1.0.0', 0, true], ['1.1.0', 9], ['1.2.0', 100]],
      ['a version that nobody can read', 'latest', null, ['1.0.0', 0, true], ['latest', 9]],
    ];
    for (const [what, version, expected, ...versions] of cases) for (const order of [versions, versions.toReversed()]) assert.equal(lostProof(all(...order), version, semver), expected, what);
    // Python: the files of the whole part, and one file without a proof is enough.
    const file = (filename, at, proof) => ({ filename, 'upload-time': day(at), provenance: proof ? 'https://pypi.org/integrity/x' : null });
    const files = [file('my_part-1.0-py3-none-any.whl', 0, true), file('my-part-1.0.tar.gz', 0, true), file('my_part-1.0.post1-py3-none-any.whl', 5, true), file('my_part-1.1-py3-none-any.whl', 9, true), file('my-part-1.1.tar.gz', 9, false), file('strange.exe', 9, false)];
    assert.deepEqual([lostProof(versionsOf(files), '1.1.0', python), lostProof(versionsOf(files.filter(f => f.provenance)), '1.1', python)], ['1.0.post1', null]);
  });

  const proofFrom = (repository, predicate = { buildDefinition: { externalParameters: { workflow: { repository, path: 'x.yml' } } } }) => ({ attestations: [{ predicateType: 'https://github.com/npm/attestation/x' }, { predicateType: 'https://slsa.dev/provenance/v1', bundle: { dsseEnvelope: { payload: Buffer.from(JSON.stringify({ predicate })).toString('base64') } } }] });

  test('T2-36 a proof that names another place than before, and a part that is new altogether', async t => {
    const p = await project(t, { [LIST]: list({ moved: '1.1.0', stayed: '1.1.0', false: '1.0.0', mine: '1.1.0', hurry: '1.0.0' }) }, { [FILE]: intake({ waitDays: 3 }), [LIST]: list({ mine: '1.0.0' }) }), proof = { attestations: {} };
    for (const n of ['moved', 'stayed']) p.answers.part(n, '1.1.0', { before: { '1.0.0': proof }, proof });
    for (const [n, v, place] of [['moved', '1.0.0', 'https://github.com/some/part'], ['moved', '1.1.0', 'https://github.com/else/part'], ['stayed', '1.0.0', 'https://github.com/some/part'], ['stayed', '1.1.0', 'https://github.com/Some/part.git']]) p.answers.put(`https://registry.npmjs.org/-/npm/v1/attestations/${n}@${v}`, proofFrom(place));
    p.answers.part('false', '1.0.0', { young: true, hours: 24 * 29 }); p.answers.part('mine', '1.1.0', { young: true, hours: 24 * 29 }); p.answers.part('hurry', '1.0.0', { young: true, hours: 5 });
    const r = await p.final();
    // "mine" was there before. What is too new as a version is not said a second time.
    assert.deepEqual([r.exitCode, found(r)], [1, [['false', 'young'], ['hurry', 'waiting'], ['moved', 'proof']]], JSON.stringify(r.errors));
    assert.match(intakeOf(r).findings[2].message, /names https:\/\/github\.com\/else\/part, but that of 1\.0\.0 named https:\/\/github\.com\/some\/part\. /);
  });

  // What the verifier says about the proof of a part stands in the proof itself, see fake-scanner.js.
  const said = planted => ({ attestations: [{ predicateType: 'https://slsa.dev/provenance/v1', planted }] }), at = (name, version) => `https://registry.npmjs.org/-/npm/v1/attestations/${name}@${version}`, PROOF = { attestations: {} };

  test('T2-36 a proof that is not genuine is a finding, one that cannot be verified is a note, and without the verifier nothing is ready', async t => {
    const p = await project(t, { [LIST]: list({ forged: '1.0.0', fine: '1.0.0', later: '1.0.0', gone: '1.0.0', bare: '1.0.0' }) });
    for (const n of ['forged', 'fine', 'later', 'gone']) p.answers.part(n, '1.0.0', { proof: PROOF });
    p.answers.part('bare', '1.0.0');
    p.answers.put(at('forged', '1.0.0'), said({ state: 'false', place: null, why: 'it is about another file' }));
    p.answers.put(at('fine', '1.0.0'), said({ state: 'good', place: 'https://github.com/some/part', why: null }));
    p.answers.put(at('later', '1.0.0'), said({ state: 'unknown', place: null, why: 'it stands in a log that this release does not know' }));
    const r = await p.final();
    assert.deepEqual([r.exitCode, found(r)], [1, [['forged', 'proof']]], JSON.stringify(r.errors));
    assert.equal(intakeOf(r).findings[0].message, 'forged 1.0.0: its proof of origin is not genuine (pkg:npm/forged@1.0.0): it is about another file. Do not take it before its makers explain this');
    assert.ok(intakeOf(r).notes.includes('later 1.0.0: its proof of origin could not be verified, because it stands in a log that this release does not know'), JSON.stringify(intakeOf(r).notes));
    // Without the verifier: what was found is still said, and if nothing was found the check did not run. It is not asked about a part without a proof.
    const without = await project(t, { [LIST]: list({ fine: '1.0.0' }) });
    without.answers.part('fine', '1.0.0', { proof: PROOF }); without.answers.put(at('fine', '1.0.0'), said({ state: 'good', place: null, why: null }));
    const none = intakeOf(await without.final({ TEST_NO_ENGINE: 'provenance' }));
    assert.deepEqual([none.result, none.reason], ['not_run', 'missing_need: provenance'], none.message);
    without.commit({ [LIST]: list({ bare: '1.0.0' }) }); without.answers.part('bare', '1.0.0');
    assert.equal(intakeOf(await without.final({ TEST_NO_ENGINE: 'provenance' })).result, 'passed');
  });

  test('T2-36 the real verifier: a real proof is good, the same proof at another part is not', { skip: real.skip }, async t => {
    const [npm] = REAL, p = await project(t, { [LIST]: list({ sigstore: '4.0.0', stolen: '4.0.0' }) }), proof = { ...PROOF, integrity: `sha512-${Buffer.from(npm.sum, 'hex').toString('base64')}` };
    real.install(p.home, 'provenance');
    for (const n of ['sigstore', 'stolen']) { p.answers.part(n, '4.0.0', { proof }); p.answers.put(at(n, '4.0.0'), npm.proof); }
    const r = await p.final({ TEST_NO_ENGINE: 'provenance' });
    assert.deepEqual([r.exitCode, found(r)], [1, [['stolen', 'proof']]], JSON.stringify(intakeOf(r)));
    assert.match(intakeOf(r).findings[0].message, /: it is about another file\. /);
  });

  test('T2-36 the real verifier finds each planted forgery, and says of an unknown log that it does not know it', { skip: real.skip }, async t => {
    const { WZ_ENGINES } = await real.given(t, ['provenance']), { words: [program, ...fixed], env } = JSON.parse(WZ_ENGINES).provenance, folder = tempFolder(t);
    const run = words => execFileSync(program, [...fixed, ...words], { env, windowsHide: true }), { missed, falseAlarms } = lookAt(run, folder);
    assert.deepEqual([missed, falseAlarms], [[], []]);
    const ask = (...questions) => { const [from, to] = ['q.json', 'a.json'].map(f => path.join(folder, f)); fs.writeFileSync(from, JSON.stringify(questions)); run([from, to]); return JSON.parse(fs.readFileSync(to, 'utf8')).map(a => a.state); };
    const changed = (i, change) => { const q = structuredClone(REAL[i]); change(q); return q; };
    assert.deepEqual(ask(
      changed(0, q => { q.proof.attestations[0].bundle.verificationMaterial.tlogEntries[0].logId.keyId = Buffer.alloc(32).toString('base64'); }),
      changed(1, q => { q.proof.attestation_bundles[0].attestations[0].version = 2; }),
      changed(1, q => { q.proof = null; }), changed(0, q => { q.proof.attestations = []; }),
      changed(0, q => { q.place = 'https://github.com/Sigstore/sigstore-js'; }), changed(1, q => { q.place = 'GitHub pypa/sampleproject'; })), ['unknown', 'unknown', 'unknown', 'unknown', 'good', 'good']);
  });

  test('T2-36 the place in a proof is read in each form, and what is not understood is no finding', async () => {
    const at = n => new Date(Date.UTC(2026, 0, n)).toISOString(), all = (...proofs) => proofs.map((proof, i) => ({ version: `1.${i}.0`, at: at(i + 1), proof })), moved = (list, version) => movedProof(list, version, semver, async x => x === 'silent' ? null : x);
    assert.deepEqual([await moved(all('a', 'b', 'b'), '1.1.0'), await moved(all('a', 'b', 'b'), '1.2.0'), await moved(all('a', null, 'b'), '1.2.0'), await moved(all('a', 'A'), '1.1.0'), await moved(all('a', null), '1.1.0'), await moved(all(null, 'b'), '1.1.0'), await moved(all('a', 'silent'), '1.1.0'), await moved(all('silent', 'b'), '1.1.0')],
      [{ version: '1.0.0', from: 'a', to: 'b' }, null, { version: '1.0.0', from: 'a', to: 'b' }, null, null, null, null, null]);
    const github = 'https://github.com/some/part', old = uri => proofFrom(null, { invocation: { configSource: { uri } } });
    assert.deepEqual([placeInNpm(proofFrom(github)), placeInNpm(old(`git+${github}@refs/heads/main`)), placeInNpm(proofFrom(null, { buildDefinition: { externalParameters: { source: `git+${github}.git` } } })), placeInNpm(proofFrom(7)), placeInNpm({ attestations: [] }), placeInNpm(null)], [github, github, github, null, null, null]);
    const by = publisher => placeInPyPI({ attestation_bundles: [{ publisher }] });
    assert.deepEqual([by({ kind: 'GitHub', repository: 'some/part', workflow: 'a.yml' }), by({ kind: 'Google', email: 'a@b.test' }), by({ kind: 'New' }), placeInPyPI(null)], ['GitHub some/part', 'Google a@b.test', null, null]);
  });

  test('T2-36 versions stand in the order of their registry', () => {
    for (const [form, early, ...all] of [[semver, 5, '1.0.0-1', '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-rc.1', '1.0.0', '1.0.1', '1.2.0', '1.10.0', '2.0.0'], [python, 5, '1.0.dev1', '1.0a1', '1.0a2.dev1', '1.0a2', '1.0rc1', '1.0', '1.0.post1', '1.0.1', '1.10', '1!0.1']]) {
      const read = all.map(v => form.read(v));
      read.forEach((a, i) => { assert.equal(a.early, i < early, all[i]); read.forEach((b, j) => assert.equal(Math.sign(form.compare(a.key, b.key)), Math.sign(i - j), `${all[i]} and ${all[j]}`)); });
    }
    for (const [a, b] of [['1.0', '1.0.0'], ['1.0-rc.1', '1.0rc1'], ['1.0-1', '1.0.post1'], ['1.0+local', '1.0']]) assert.equal(python.compare(python.read(a).key, python.read(b).key), 0, `${a} and ${b}`);
    assert.deepEqual([semver.read('1.0'), semver.read('x'), python.read('x')], [null, null, null]);
  });

  test('T2-36 a name resembles a much used one by one letter, two that changed places, or the order of its words', () => {
    const list = { names: ['left-pad', 'chalk', 'glob', 'lodash.merge'], scopes: ['babel', 'vue'] };
    for (const [name, like] of [['leftpad', 'left-pad'], ['left-padd', 'left-pad'], ['lfet-pad', 'left-pad'], ['pad-left', 'left-pad'], ['pad_left', 'left-pad'], ['chalc', 'chalk'], ['halk', 'chalk'], ['lodash-merge', 'lodash.merge'], ['@bable/core', '@babel'], ['@babl/core', '@babel'],
      ['left-pad', null], ['right-pad', null], ['left-pads-x', null], ['chkla', null], ['globe', null], ['@babel/anything', null], ['@vuer/core', null], ['@somebody/chalc', null]]) assert.equal(resembles(name, list), like, name);
    // With the list that wz brings: known traps, much used names that are close to each other, and a registry without a list.
    for (const [name, like] of [['crossenv', 'cross-env'], ['electorn', 'electron'], ['mongose', 'mongoose'], ['express', null], ['jsdoc', null], ['@types/anything', null]]) assert.equal(resembled('npm', name), like, name);
    // Python: capitals, "-", "_" and "." make no other name.
    for (const [name, like] of [['reqeusts', 'requests'], ['Reqeusts', 'requests'], ['djanga', 'django'], ['dateutil_python', 'python-dateutil'], ['Requests', null], ['python_dateutil', null], ['Python.DateUtil', null], ['ruamel_yaml', null], ['my-own-thing', null]]) assert.equal(resembled('PyPI', name), like, name);
    assert.deepEqual([resembled('crates.io', 'sedre'), resembled('', 'x'), resembled('../npm', 'crossenv')], [null, null, null]);
    for (const kind of ['npm', 'PyPI']) { const { source, version, date, licence, licenceText } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'engines', 'much-used', `${kind}.json`), 'utf8')); assert.ok(source && version && date && licence && licenceText, kind); }
  });

  test('T2-36 a rule with "or" and "and" is read as it is written', () => {
    const allowed = ['MIT', 'Apache-2.0', 'GPL-2.0-only WITH Classpath-exception-2.0'];
    for (const [licence, yes] of [['MIT', 1], ['mit', 1], ['GPL-3.0-only', 0], ['MIT OR GPL-3.0-only', 1], ['MIT AND GPL-3.0-only', 0], ['MIT AND Apache-2.0', 1], ['(MIT OR X) AND Apache-2.0', 1], ['MIT OR X AND Y', 1], ['(MIT OR X) AND Y', 0],
      ['GPL-2.0-only WITH Classpath-exception-2.0', 1], ['MIT WITH Commons-Clause', 0], ['MIT OR', 0], ['(MIT', 0], ['MIT X', 0], ['', 0], ['OR MIT', 0]]) assert.equal(permitted(licence, allowed), Boolean(yes), licence);
  });

  test('T2-36 a licence is recognised by its whole text; one more sentence and it is not', () => {
    assert.equal(nameOf(MIT), 'MIT');
    assert.equal(nameOf(MIT.replace(/(.{60}\S*) /g, '$1\n')), 'MIT', 'lines that break elsewhere, also before the word "copyright"');
    assert.equal(nameOf(MIT.replace('MIT License', 'The MIT License (MIT)').replace('Somebody', 'Another, Inc. All rights reserved.')), 'MIT');
    for (const more of [`${MIT}\nNot for sale.`, `Only for schools.\n${MIT}`, MIT.replace('Somebody', 'Somebody. Commercial use needs a licence.'), MIT.replace('free of charge, ', ''), COMMONS, '']) assert.equal(nameOf(more), null, more.slice(0, 60));
    const apache = fs.readFileSync(path.join(__dirname, 'texts', 'Apache-2.0.txt'), 'utf8'), body = apache.slice(0, apache.indexOf('APPENDIX'));
    assert.deepEqual([nameOf(apache), nameOf(body), nameOf(body.replace(/\s*END OF TERMS AND CONDITIONS\s*$/, '')), nameOf(apache.replace('[yyyy] [name of copyright owner]', '2020 Somebody'))], Array(4).fill('Apache-2.0'));
    assert.deepEqual([nameOf(`${apache}\nNot for sale.`), nameOf(`${body}\nNot for sale.`), nameOf(`Note\n${apache}`)], [null, null, null]);
  });

  test('T2-36 which parts the project names itself is read from each kind of list, and is not guessed', () => {
    const deno = require('./texts/deno.js');
    for (const [form, { yes, no, unknown = [] }] of Object.entries(deno.named)) { const ask = named('a/deno.lock', JSON.stringify(deno.lists[form]), null); for (const [names, answer] of [[yes, true], [no, false], [unknown, null]]) for (const name of names) assert.equal(ask({ kind: 'npm', name }), answer, `form ${form}: ${name}`); }
    for (const { file, text, beside: other = null, kind, yes = [], no = [], unknown = [] } of require('./texts/named.js')) {
      const ask = named(file, text, other), said = names => names.map(name => [name, ask({ kind, name })]);
      assert.deepEqual([said(yes), said(no), said(unknown)], [yes.map(n => [n, true]), no.map(n => [n, false]), unknown.map(n => [n, null])], `${file}\n${text.slice(0, 200)}`);
    }
    assert.deepEqual(['a/b/yarn.lock', 'poetry.lock', 'go.mod', 'unknown.lock'].map(beside), ['a/b/package.json', 'pyproject.toml', null, null]);
    for (const file of ['package-lock.json', 'yarn.lock', 'bun.lock', 'packages.lock.json', 'deno.lock']) for (const text of ['', '{ broken', 'null', '[]', '{}']) assert.equal(named(file, text, '{ broken')({ kind: 'npm', name: 'x' }), null, `${file}: ${text}`);
  });

  test('T2-36 the place of a part is read from lists of eleven kinds', () => {
    const { lists, expected, addresses } = require('./texts/places.js'), said = {};
    for (const [file, parts] of Object.entries(expected)) {
      const place = places(file, lists[file]);
      said[file] = parts.map(([kind, name, version]) => { const p = place({ kind, name, version }); return [kind, name, version, p?.own ? 'own' : p?.from ?? 'usual']; });
    }
    assert.deepEqual(said, expected);
    assert.deepEqual(direct('requirements.txt', lists['requirements.txt']).map(p => [p.name, p.version]), addresses);
  });
});
