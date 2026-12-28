'use strict';
// R3-57: the installer places one start skill for each agent on this device, replaces only its own, and touches nothing else there.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root, windows, tempFolder, filesIn, environment, wz } = require('./helpers.js');
const { maker, release, install, shell, bin } = require('./sample-release.js');
const claude = require('../core/adapters.js').get('claude');
const startSkill = require('../core/start-skill.js');
const { startFile } = require('../core/guide.js');

const fileOf = home => path.join(home, '.claude', 'skills', 'wizzed', 'SKILL.md');
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
// Every file of a folder with its content, and every folder.
const all = folder => Object.fromEntries(fs.readdirSync(folder, { recursive: true, withFileTypes: true }).map(e => { const p = path.join(e.parentPath, e.name); return [path.relative(folder, p), e.isFile() ? fs.readFileSync(p, 'utf8') : null]; }));
// The settings without the usage guard, which the installer places too (R4-59).
const unguarded = files => ({ ...files, 'settings.json': JSON.stringify(claude.guard.put(JSON.parse(files['settings.json']), null)) });
const agentHome = t => { const home = tempFolder(t, 'wz home ü '); write(path.join(home, '.claude', 'settings.json'), '{"own":true}'); write(path.join(home, '.claude', 'skills', 'other', 'SKILL.md'), 'of somebody else'); return home; };

test('T3-57 installing, installing again and going back change only the start skill', async t => {
  const home = agentHome(t), agent = path.join(home, '.claude'), before = all(agent), from = await maker(t);
  const old = release(t, from, { version: '1.0.0' }), now = release(t, from, { version: '1.1.0' });
  fs.rmSync(path.join(old, 'skills', 'wizzed'), { recursive: true });
  const states = r => { assert.equal(r.exitCode, 0, r.stdout + r.stderr); return r.value.data.skills.map(s => `${s.agent}: ${s.state}`); };
  const bare = () => unguarded(all(agent)), others = () => { const { [path.join('skills', 'wizzed')]: _, [path.join('skills', 'wizzed', 'SKILL.md')]: __, ...rest } = bare(); return rest; };

  assert.deepEqual(states(await install(old, home)), ['claude: none']); assert.deepEqual(bare(), before);
  assert.deepEqual(states(await install(now, home)), ['claude: placed']); assert.deepEqual(others(), before);
  const text = fs.readFileSync(fileOf(home), 'utf8'), call = text.match(/^ *"(.+)" --guide start$/m);
  assert.equal(path.resolve(call[1]), bin(home, 'wz')); assert.ok(!text.includes('{wz}'));

  // The words of the skill lead to the guide of this release, and there "wz" is the same file.
  const guide = await shell(call[1].replaceAll('/', path.sep), ['--guide', 'start', '--json'], { home });
  assert.equal(guide.exitCode, 0, guide.stdout + guide.stderr);
  assert.equal(guide.value.data.version, '1.1.0'); assert.equal(guide.value.data.wz, `"${call[1]}"`);

  const time = fs.statSync(fileOf(home)).mtimeMs;
  assert.deepEqual(states(await install(now, home)), ['claude: kept']); assert.equal(fs.statSync(fileOf(home)).mtimeMs, time);
  const back = () => shell(bin(home, 'wz-install'), ['--back', '--json'], { home });
  assert.deepEqual(states(await back()), ['claude: removed']); assert.deepEqual(bare(), before);
  assert.deepEqual(states(await back()), ['claude: placed']); assert.equal(fs.readFileSync(fileOf(home), 'utf8'), text);

  // Changed by hand: it stays, the installation succeeds, and a person reads why.
  fs.appendFileSync(fileOf(home), 'mine\n');
  const warned = await shell(bin(home, 'wz-install'), [], { home });
  assert.equal(warned.exitCode, 0, warned.stderr); assert.match(warned.stderr, /warning START_SKILL_FOREIGN: .*wizzed/);
  assert.equal(fs.readFileSync(fileOf(home), 'utf8'), `${text}mine\n`); assert.deepEqual(others(), before);
});

// In this process, with the profile of the test.
function here(t, home, more = {}) {
  const env = environment(home, more), before = { ...process.env };
  for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
  Object.assign(process.env, env);
  t.after(() => { for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k]; Object.assign(process.env, before); });
  return { place: (from = root) => startSkill.place(from), look: () => startSkill.look(root).map(w => w.code) };
}
const codes = r => [...r.skills.map(s => s.state), ...r.warnings.map(w => w.code)];

test('T3-57 a foreign skill, a link and a changed file stay, and an empty folder is used', t => {
  const home = agentHome(t), at = here(t, home), file = fileOf(home), folder = path.dirname(file);
  assert.deepEqual(at.look(), ['START_SKILL_MISSING']);

  write(file, '---\nname: wizzed\n---\nanother one\n');
  let before = all(home);
  assert.deepEqual(codes(at.place()), ['foreign', 'START_SKILL_FOREIGN']); assert.deepEqual(at.look(), ['START_SKILL_FOREIGN']); assert.deepEqual(all(home), before);

  fs.rmSync(file); write(path.join(folder, 'notes.txt'), 'x'); before = all(home);
  assert.deepEqual(codes(at.place()), ['foreign', 'START_SKILL_FOREIGN']); assert.deepEqual(all(home), before);
  fs.rmSync(path.join(folder, 'notes.txt'));
  assert.deepEqual(codes(at.place()), ['placed']); assert.deepEqual(at.look(), []);

  // Other line breaks are no change; a release that has another text replaces ours.
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('\n', '\r\n'));
  assert.deepEqual(codes(at.place()), ['kept']);
  const other = tempFolder(t); write(path.join(other, 'skills', 'wizzed', 'SKILL.md'), '---\nname: wizzed\n---\nRun {wz}\n');
  assert.deepEqual(codes(at.place(other)), ['placed']); assert.deepEqual(at.look(), ['START_SKILL_MISSING']);
  assert.ok(fs.readFileSync(file, 'utf8').includes(`Run "${startFile()}"\n`));

  // A folder of ours that got another file keeps it when our skill goes.
  write(path.join(folder, 'notes.txt'), 'x');
  assert.deepEqual(codes(at.place(tempFolder(t))), ['removed']); assert.deepEqual(filesIn(folder).map(f => path.basename(f)), ['notes.txt']);

  // A link, also one to a folder that looks like ours.
  fs.rmSync(folder, { recursive: true });
  const target = path.join(home, 'elsewhere'); fs.mkdirSync(target); fs.symlinkSync(target, folder, windows ? 'junction' : 'dir');
  assert.deepEqual(codes(at.place()), ['foreign', 'START_SKILL_FOREIGN']); assert.deepEqual(fs.readdirSync(target), []); assert.ok(fs.lstatSync(folder).isSymbolicLink());
});

test('T3-57 an agent that is not on this device gets nothing, and a moved folder is followed', t => {
  const home = tempFolder(t), at = here(t, home);
  assert.deepEqual(at.place(), { skills: [], warnings: [] }); assert.deepEqual(at.look(), []); assert.deepEqual(fs.readdirSync(home), []);
  process.env.CLAUDE_CONFIG_DIR = path.join(home, 'moved'); fs.mkdirSync(process.env.CLAUDE_CONFIG_DIR);
  assert.deepEqual(at.place().skills.map(s => [s.file, s.state]), [[path.join(home, 'moved', 'skills', 'wizzed', 'SKILL.md'), 'placed']]);
  assert.deepEqual(fs.readdirSync(home), ['moved']);
});

test('T3-57 what cannot be written is a warning, and the installation goes on', t => {
  const home = tempFolder(t), at = here(t, home);
  write(path.join(home, '.claude', 'skills'), 'a file where a folder should be');
  assert.deepEqual(codes(at.place()), ['failed', 'START_SKILL_FAILED']);
});

test('T3-57 a session that wz started gets no guide, and every other one does', t => {
  const home = tempFolder(t), cwd = tempFolder(t), id = '0a1b2c3d-0000-4000-8000-0123456789ab', ask = session => wz(['--guide', 'start', '--json'], { cwd, home, env: { WZ_SESSION: session } });
  assert.equal(ask(id).exitCode, 0); assert.equal(ask('my-session').exitCode, 0); assert.equal(ask('../..').exitCode, 0);
  fs.mkdirSync(path.join(home, '.wizzed', 'state', 'sessions', id), { recursive: true });
  const refused = ask(id);
  assert.equal(refused.exitCode, 3); assert.equal(JSON.parse(refused.stdout).errors[0].code, 'STARTED_BY_WZ');
  assert.equal(ask('my-session').exitCode, 0);
});
