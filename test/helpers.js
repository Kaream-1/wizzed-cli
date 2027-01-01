'use strict';
// What several tests need. Nothing here touches the real user profile: each test gets its own.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const cli = path.join(root, 'core', 'cli.js');
const windows = process.platform === 'win32';
const { PARTS } = require('../install/install.js');
const gitFile = require('../core/process.js').locate(['git'], { cwd: root }).file; // As wz finds it: on Windows without the starter of Git, which costs a second start.

// A program that has just ended can keep its file for half a minute on Windows, while a virus scanner still looks at it. Nothing is left
// behind silently: what cannot be removed is a failure and is named, because the error of rmSync names only the folder.
const PATIENCE = 90_000;
async function remove(folder) {
  for (const until = Date.now() + PATIENCE; ;) try { return fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) {
    if (Date.now() > until) throw new Error(`${folder} cannot be removed (${e.code}). Left: ${filesIn(folder).slice(0, 5).join(', ')}`);
    await new Promise(r => setTimeout(r, 250));
  }
}

// The real path, because the temporary folder may be given in a short form.
function tempFolder(t, name = 'wz-') {
  const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), name)));
  t.after(() => remove(folder));
  return folder;
}

function environment(home, extra = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(home, 'no-such-gitconfig') };
  for (const name of ['NODE_TEST_CONTEXT', 'WZ_AGENT', 'WZ_SESSION', 'WZ_MODEL', 'WZ_PROCESS', 'WZ_BRANCH', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'CLAUDE_CONFIG_DIR']) delete env[name];
  return { ...env, ...extra };
}

// Not fs.cpSync: with Node 24 on Windows it copies into a folder with a wrong name if the path has non-English letters.
function copyTree(from, to) {
  if (fs.statSync(from).isFile()) { fs.mkdirSync(path.dirname(to), { recursive: true }); return fs.copyFileSync(from, to); }
  for (const file of filesIn(from)) copyTree(file, path.join(to, path.relative(from, file)));
}

const answer = r => ({ exitCode: r.status, stdout: r.stdout, stderr: r.stderr });

// Runs wz from the source and waits for it. `before` holds options for the runtime itself.
function wz(words, { cwd, home, env, before = [] }) {
  return answer(spawnSync(process.execPath, [...before, cli, ...words], { cwd, env: environment(home, env), encoding: 'utf8', windowsHide: true }));
}

// The same without waiting, for tests that start several at once.
function startWz(words, { cwd, home, env, before = [] }) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...before, cli, ...words], { cwd, env: environment(home, env), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = { stdout: '', stderr: '' };
    for (const s of ['stdout', 'stderr']) child[s].setEncoding('utf8').on('data', d => { out[s] += d; });
    child.on('error', reject).on('close', status => resolve(answer({ status, ...out })));
  });
}

// Git without the settings of this computer. Returns its output.
// Without its automatic maintenance: a commit starts it in the background, where it still writes into .git while a test reads there.
// Only here and not in environment(): maintenance that wz itself starts must stay visible to the tests.
const git = (cwd, ...words) => execFileSync(gitFile, ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'maintenance.auto=false', ...words],
  { cwd, env: environment(cwd), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();

// The folders that the installer creates (T1-28 tests it): Spec 01, section 2. Without the engines, which would have to be fetched.
function layOut(home, runtime = process.execPath) {
  const { version } = require('../package.json');
  const app = path.join(home, '.wizzed', 'app', version), bin = path.join(home, '.wizzed', 'bin');
  fs.mkdirSync(path.join(app, 'runtime'), { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  for (const part of PARTS) copyTree(path.join(root, part), path.join(app, part));
  fs.copyFileSync(runtime, path.join(app, 'runtime', windows ? 'node.exe' : 'node'));
  const name = windows ? 'wz.cmd' : 'wz', start = path.join(bin, name);
  fs.writeFileSync(start, fs.readFileSync(path.join(root, 'install', name), 'utf8').replaceAll('{version}', version), { mode: 0o755 });
  return { start, app };
}

function filesIn(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name));
}

// One success and one failure for each command, one file per command in test/cases/.
function cases() {
  return Object.fromEntries(fs.readdirSync(path.join(__dirname, 'cases')).map(f => [path.basename(f, '.js'), require('./cases/' + f)]));
}

module.exports = { root, cli, windows, remove, tempFolder, environment, wz, startWz, git, layOut, copyTree, filesIn, cases };
