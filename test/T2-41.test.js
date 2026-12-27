'use strict';
// R2-41: the impact engine is used through its command only. It writes no instruction file, skill, hook or agent setting, needs no model,
// key or network, and can be removed without losing a record.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const { root, tempFolder, filesIn } = require('./helpers.js');
const { node } = require('./claimed-project.js');
const { FILES, KNOWN, own, impactProject } = require('./impact-project.js');
const { real } = require('./real-engines.js');
const engines = require('../core/engines.js');
const wrapper = require('../adapters/impact/graphify.js');

const ENGINE = { engine: 'impact', update: ['wz:impact'], ask: ['wz:impact'], timeoutSeconds: 600 };
const SETTINGS = ['.claude/settings.json', '.claude/CLAUDE.md', '.codex/config.toml', '.gemini/settings.json', '.config/opencode/opencode.json', '.gitconfig'];
// Files of the project with the names of parts that the engine loads. Without isolation its program would run them.
const TRAP = "open('trapped', 'a').write(__name__)\n", TRAPS = { 'graphify/__init__.py': TRAP, 'graphify/__main__.py': TRAP, 'networkx.py': TRAP, 'json.py': TRAP };
// What an old version of the engine left in a project. At every start it would repair this without being asked.
const LEFT = { '.opencode/plugins/graphify.js': '// graphify OpenCode plugin\nexport default {};\n', '.opencode/opencode.json': '{"plugin":[".opencode/plugins/graphify.js"]}' };
const contents = (folder, leave = []) => Object.fromEntries(filesIn(folder).map(f => [path.relative(folder, f).split(path.sep).join('/'), f]).filter(([n]) => !leave.some(l => n.startsWith(l))).map(([n, f]) => [n, fs.readFileSync(f, 'latin1')]));

test('T2-41 the wrapper asks for two commands of the engine only', async t => {
  const data = tempFolder(t), said = [];
  fs.writeFileSync(path.join(data, 'graph.json'), JSON.stringify({ nodes: [{ id: 'a', source_file: 'a.ts' }], links: [] }));
  const run = async words => { said.push(words[0]); return { exitCode: 0, stderr: '', stdout: 'Affected nodes for a.ts\nRelations: calls\nDepth: 1\nNo affected nodes found.\n' }; };
  await wrapper.update({ run });
  await wrapper.ask({ run, data, files: ['a.ts'], all: ['a.ts'] });
  assert.deepEqual(said, ['update', 'affected']);
  assert.equal(wrapper.env(data).GRAPHIFY_OUT, data);
  // For every start of the engine, not only for those of the wrapper.
  const { env } = engines.list().engines.find(e => e.id === 'impact');
  assert.deepEqual([env.PYTHONHASHSEED, env.PYTHONSAFEPATH, env.GRAPHIFY_NO_AUTO_REFRESH], ['0', '1', '1']);
});

test('T2-41 agent settings and project stay as they are, and the engine can be removed', { skip: real.skip }, async t => {
  const p = await impactProject(t, own(ENGINE), { claim: true, change: x => { x.checks = [node('unit', '')]; }, files: { 'AGENTS.md': 'own\n', 'CLAUDE.md': 'own\n', ...LEFT, ...TRAPS } });
  real.install(p.home, 'impact');
  for (const f of SETTINGS) { fs.mkdirSync(path.dirname(path.join(p.home, f)), { recursive: true }); fs.writeFileSync(path.join(p.home, f), '{"own":true}'); }
  assert.equal((await p.final()).data.ready, true);
  const place = engines.list().engines.find(e => e.id === 'impact').version, folder = path.join(p.home, '.wizzed', 'engines', 'impact', place);
  // AppData: the shell of Windows, with which wz holds the programs of a check, makes it.
  const look = () => [contents(p.home, ['.wizzed/', 'AppData/']), contents(p.cwd), contents(path.join(p.home, '.wizzed', 'records'))], before = look();
  const r = await p.impact('src/db.ts');
  assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
  assert.deepEqual(p.usersOf(r, 'src/db.ts'), KNOWN['src/db.ts']);
  assert.ok(!fs.existsSync(path.join(p.cwd, 'trapped')), 'no code of the project ran inside the engine');
  assert.deepEqual(look(), before);

  // Its own files are as they were too: otherwise wz would not start it again.
  assert.equal((await p.impact('src/lonely.ts')).exitCode, 0);

  // Gone with its data: no answer any more, but every record stands and the commit is as ready as before.
  for (const f of [folder, path.join(p.home, '.wizzed', 'state', 'impact')]) fs.rmSync(f, { recursive: true });
  const later = await p.impact('src/db.ts');
  assert.deepEqual([later.exitCode, later.data.reason], [4, 'missing_need: impact']);
  assert.deepEqual(look(), before);
  const status = await p.status();
  assert.deepEqual([status.exitCode, status.data.ready], [0, true]);
});

test('T2-41 the engine tries no connection, and starts no program but Git', { skip: real.skip }, async t => {
  const home = tempFolder(t), cwd = tempFolder(t), data = path.join(home, 'data'), notes = path.join(home, 'notes');
  real.install(home, 'impact');
  const engine = engines.list().engines.find(e => e.id === 'impact'), program = path.join(home, '.wizzed', 'engines', 'impact', engine.version, engine.start[engines.system][0]);
  for (const [f, text] of Object.entries(FILES)) { fs.mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); fs.writeFileSync(path.join(cwd, f), text); }
  // Enough files, and two workers: with these it opens processes of its own, as it does by itself in a large project.
  for (let i = 0; i < 60; i++) fs.writeFileSync(path.join(cwd, `more${i}.ts`), `import { load } from './src/db';\nexport const n${i} = load('${i}');\n`);
  const env = { ...process.env, HOME: home, USERPROFILE: home, ...engine.env, ...wrapper.env(data), GRAPHIFY_MAX_WORKERS: '2' };
  const record = (module, ...words) => { fs.rmSync(notes, { force: true }); const said = execFileSync(program, ['-I', '-B', path.join(root, 'test', 'record-calls.py'), notes, module, ...words], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return { said, notes: fs.readFileSync(notes, 'utf8').trim().split(/\r?\n/) }; };
  // On Windows, Python asks the system for the name of this computer to find out which system it is. That is no connection.
  const network = list => list.filter(n => /^(socket\.(?!__new__|gethostname )|urllib|http|ftplib|smtplib)/.test(n)), programs = list => list.filter(n => /^(subprocess|os)\.(?!fork)/.test(n)), processes = list => list.filter(n => /^(process$|os\.fork)/.test(n)).length;

  assert.ok(network(record('planted').notes).some(n => n.startsWith('socket.connect') && n.includes('127.0.0.1')), 'the recorder sees a connection');
  const update = record('graphify', 'update', '.', '--no-cluster'), ask = record('graphify', 'affected', 'src/db.ts', '--depth', '9');
  assert.match(ask.said, /src\/roles\.ts/);
  assert.match(ask.said, /more59\.ts/);
  assert.ok(processes(update.notes) > 1, 'the recorder sees its own processes too');
  for (const { notes: list } of [update, ask]) {
    assert.deepEqual(network(list), []);
    // "ver" is a word of the shell of Windows. Python asks it for the version of the system if the first way gives no answer.
    assert.deepEqual(programs(list).filter(n => !/'git[ ']|\\cmd\.exe \/c "ver"'/.test(n)), []);
  }
  t.diagnostic(`processes seen: ${processes(update.notes)}; programs: ${programs(update.notes).length}`);
});
