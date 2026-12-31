'use strict';
// R3-13: a pack is a skill plus pack.json, and passes its schema. It can add checks and raise a class, and never the opposite.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root, tempFolder, git, wz } = require('./helpers.js');
const { claimed } = require('./claimed-project.js');
const { makeProject } = require('./sample-project.js');
const { PARTS } = require('../install/install.js');
const packs = require('../core/packs.js');
const { classify } = require('../core/class.js');
const { pack, practice, prints, skill, write, readable, component } = require('./pack-project.js');

test('T3-13 a valid pack passes, and broken ones are refused with their place', () => {
  assert.deepEqual([readable(pack('example')), readable(practice('example'))], [[], []]);
  assert.deepEqual(readable(pack('example'), { text: `\uFEFF---\r\nname: "example"\r\ndescription: >\r\n  Knows it.\r\n---\r\n` }), [], 'also with the line ends of Windows');
  const broken = {
    'level: is missing': [(({ level, ...rest }) => rest)(pack('example'))],
    'there is no SKILL.md': [pack('example'), { text: null }],
    'the name in SKILL.md must be "example", not "other"': [pack('example'), { text: skill('other') }],
    'has no description': [pack('example'), { text: '---\nname: example\n---\n' }],
    'id: must be "folder"': [pack('example'), { id: 'folder' }],
    'riskRules\\[0\\]\\.class: must be one of "careful", "protected"': [pack('example', { riskRules: [{ when: ['**'], class: 'ordinary' }] })],
    'removeChecks: unknown field': [pack('example', { removeChecks: ['tests'] })],
    'versions\\.tested: 4\\.0 is outside': [pack('example', { versions: { ...pack('x').versions, tested: '4.0' } })],
    'versions\\.match: needs a group': [pack('example', { versions: { ...pack('x').versions, match: '^tool' } })],
    'sources: is empty': [pack('example', { sources: [] })],
  };
  for (const [says, [value, more]] of Object.entries(broken)) { const found = readable(value, more); assert.ok(found.some(m => new RegExp(says).test(m)), `${says}: ${found}`); }
});

test('T3-13 versions are compared by number, not by letter', () => {
  for (const [version, range, holds] of [['3.10', '>=3.9 <4', true], ['3', '>=3.0 <4', true], ['4.0.0', '>=3.0 <4', false], ['4', '<=4.0', true], ['2.9.9', '>=3.0', false], ['5.1', '>5', true], ['3.2', '=3.2', true]]) assert.equal(packs.inRange(version, range), holds, `${version} ${range}`);
});

const adds = { needs: { tool: { probe: prints('tool 3.1.4'), match: '^tool 3' } }, riskRules: [{ when: ['data/**'], class: 'careful' }], weakenedTestMarkers: ['.later('],
  checks: [{ id: 'look', purpose: 'safe', run: [process.execPath, '{pack}/look.js'], cwd: '.', when: ['**'], needs: ['tool'], stage: 'fast', timeoutSeconds: 60 }] };

test('T3-13 what a pack adds holds below its component, beside everything that the project has', async t => {
  const p = await claimed(t, [], {
    change(profile, folder) {
      profile.components = [component('all', { path: '.' }), component('shop', { packs: ['example'] })]; profile.checks = []; profile.classes = { careful: ['data/**'], protected: ['shop/data/keys/**'] };
      write(folder, pack('example', adds));
      fs.writeFileSync(path.join(folder, packs.FOLDER, 'example', 'look.js'), "require('fs').existsSync('data/bad') ? process.exit(1) : 0");
    },
    files: { 'shop/data/a.txt': 'x' },
  });
  const good = await p.final();
  assert.equal(good.exitCode, 0, JSON.stringify(good.errors));
  assert.deepEqual(good.data.results.map(r => [r.check, r.result]).filter(([id]) => !id.startsWith('wz.')), [['example.look.shop', 'passed']]);
  assert.deepEqual(good.data.class.reasons.filter(r => r.rule.startsWith('pack')), [{ class: 'careful', rule: 'pack example', paths: ['shop/data/a.txt'] }]);
  p.commit({ 'shop/data/bad': 'x' });
  assert.deepEqual(p.codes(await p.final()), ['CHECK_FAILED']);

  // Evidence from before the pack changed does not count.
  const { commit } = good.data, branch = git(p.cwd, 'branch', '--show-current');
  git(p.cwd, 'checkout', '-q', 'main');
  write(p.cwd, pack('example', { ...adds, riskRules: [] })); git(p.cwd, 'add', '-A'); git(p.cwd, 'commit', '-qm', 'pack');
  git(p.cwd, 'checkout', '-q', branch); git(p.cwd, 'reset', '-q', '--hard', commit);
  assert.deepEqual([...new Set(p.codes(await p.status()))], ['CHECK_MISSING']);

  // A pack that is gone stops the work, so that its rules do not vanish unseen.
  git(p.cwd, 'checkout', '-q', 'main'); git(p.cwd, 'rm', '-rq', packs.FOLDER); git(p.cwd, 'commit', '-qm', 'gone'); git(p.cwd, 'checkout', '-q', branch);
  const gone = await p.wz(['check']);
  assert.deepEqual([gone.exitCode, gone.errors[0].code], [2, 'PACK_MISSING']);
});

// The script says no for the component whose folder holds a file "closed".
const READY = "const fs = require('fs'), path = require('path'); console.log(fs.existsSync(path.join(process.argv[2], 'closed')) ? 'no: ' + process.argv[2] : 'ready');";
const perComponent = { engines: ['runtime'], needs: { open: { probe: ['wz:runtime', `${packs.FOLDER}/example/ready.js`, '{component}'], match: '^ready$' } },
  checks: [{ id: 'look', purpose: 'safe', run: ['wz:runtime', '{pack}/look.js'], cwd: '.', when: ['**'], needs: ['open'], stage: 'fast', timeoutSeconds: 60 }] };

test('T3-13 a need that asks about the component has an answer for each of them', async t => {
  const p = await claimed(t, [], {
    change(profile, folder) {
      profile.components = [component('a', { packs: ['example'] }), component('b', { path: 'parts/b', packs: ['example'] })]; profile.checks = [];
      write(folder, pack('example', perComponent));
      for (const [name, text] of [['ready.js', READY], ['look.js', '']]) fs.writeFileSync(path.join(folder, packs.FOLDER, 'example', name), text);
    },
    files: { 'a/x.txt': 'x', 'parts/b/closed': 'x' },
  });
  const r = await p.final(), [a, b] = ['a', 'b'].map(id => r.data.results.find(x => x.check === `example.look.${id}`));
  assert.deepEqual([a.result, b.result, b.reason], ['passed', 'not_run', 'missing_need: example/open/b'], `${a.message}\n${b.message}`);
  assert.match(b.message, /no: parts\/b/);
});

test('T3-13 a pack cannot lower a class that the project or Wizzed gives', () => {
  const profile = { components: [], facts: {}, factPaths: {}, classes: { careful: [], protected: ['a/**'] }, ci: { paths: [] }, checks: [] };
  const levelOf = packRules => classify({ ...profile, packRules }, ['a/x']).class;
  assert.deepEqual([levelOf([]), levelOf([{ pack: 'x', class: 'careful', when: ['**'] }])], ['protected', 'protected']);
});

// A rule that asks: the answer stands in the file "answer" of the commit in question, or of the folder.
const ASK = `const { execFileSync } = require('child_process'), at = process.env.WZ_COMMIT, text = at ? execFileSync('git', ['show', at + ':answer'], { encoding: 'utf8', windowsHide: true }) : require('fs').readFileSync('answer', 'utf8');
if (!/^[0-9a-f]{40}$/.test(process.env.WZ_BASE)) process.exit(9);
const [code, says = ''] = text.trim().split(' '); console.log(says); process.exit(Number(code));`;

test('T3-13 a rule that asks counts for yes and for every answer that broke down, and not for no', async t => {
  const rule = { when: ['**'], class: 'protected', asks: ['wz:runtime', '{pack}/ask.js', '{component}'] };
  const p = await claimed(t, [], {
    change(profile, folder) {
      profile.components = [component('all', { path: '.', packs: ['example'] })]; profile.checks = []; profile.classes = { careful: [], protected: [] };
      write(folder, pack('example', { engines: ['runtime'], riskRules: [rule] }));
      fs.writeFileSync(path.join(folder, packs.FOLDER, 'example', 'ask.js'), ASK);
    },
    files: { answer: '0' },
  });
  const reasons = r => r.data.class.reasons.filter(x => x.rule.startsWith('pack')).map(x => `${x.class}: ${x.rule}`);
  assert.deepEqual(reasons(await p.status()), []);
  p.commit({ answer: '1 users-break' });
  assert.deepEqual(reasons(await p.status()), ['protected: pack example: users-break']);
  p.write({ answer: '0' });
  assert.deepEqual([reasons(await p.status()), reasons(await p.wz(['check']))], [['protected: pack example: users-break'], []], 'the commit counts there, the folder here');
  p.commit({ answer: '7 lost-its-way' });
  assert.deepEqual(reasons(await p.status()), ['protected: pack example: could not be told: lost-its-way']);
});

test('T3-13 a rule that asks starts only a declared engine, and a plan leaves it out', () => {
  const asks = (words, more) => readable(pack('example', { engines: ['runtime'], riskRules: [{ when: ['**'], class: 'careful', asks: words, ...more }] })).join();
  assert.equal(asks(['wz:runtime', '{pack}/ask.js']), '');
  assert.match(asks(['node', 'ask.js']), /riskRules\[0\]\.asks: starts "node", which is not an engine/);
  assert.match(asks(['wz:other', 'x']), /riskRules\[0\]\.asks: "wz:other" is not declared under engines/);
  assert.match(asks(['wz:runtime', 'x'], { engines: ['other'] }), /riskRules\[0\]\.engines\[0\]: "other" is not declared/);
  const profile = { components: [], facts: {}, factPaths: {}, classes: { careful: [], protected: [] }, ci: { paths: [] }, checks: [], packRules: [{ pack: 'x', class: 'protected', when: ['**'], asks: ['wz:runtime', 'ask.js'] }] };
  assert.equal(classify(profile, ['a/x']).class, 'ordinary');
});

test('T3-13 wz profile --check names the fault of a pack that is still being written', t => {
  const home = tempFolder(t), cwd = makeProject(tempFolder(t), p => { p.needs = {}; p.checks = []; delete p.impact; delete p.documents; });
  write(cwd, { ...pack('example'), type: 'wish' });
  const r = JSON.parse(wz(['profile', '--check', '--json'], { cwd, home }).stdout);
  assert.deepEqual([r.exitCode, r.errors[0].code], [2, 'INVALID_FILE']);
  assert.match(r.errors[0].message, /example\/pack\.json: type: must be one of/);
});

test('T3-13 packs that ship with Wizzed are valid, and the installer copies them', () => {
  assert.deepEqual(packs.shipped().flatMap(e => e.errors), []);
  assert.equal(fs.existsSync(path.join(root, packs.SHARED)), PARTS.includes(packs.SHARED), 'the first pack in packs/ also enters the parts of the installer');
});
