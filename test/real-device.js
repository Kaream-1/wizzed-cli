'use strict';
// Runs on a real device for the tests of real-devices.js: node real-device.js <name> <address of the coordination repository>
// It works in a new user profile of its own, which it removes at the end; only Git keeps the sign-in of this device. Each line is one job
// { id, … }, and each answer one line { id, … }. Several jobs run side by side. When its input ends, the device ends.
const fs = require('fs'), net = require('net'), os = require('os'), path = require('path');
const { execFile } = require('child_process');
const { claimOf } = require('../core/claim.js');
const shared = require('../core/shared-claim.js');

const [name, repository] = process.argv.slice(2), root = path.join(__dirname, '..'), real = os.homedir();
const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wz-device-'))), home = path.join(folder, 'home');
process.env.GIT_CONFIG_GLOBAL ??= path.join(real, '.gitconfig');
Object.assign(process.env, { HOME: home, USERPROFILE: home, GIT_TERMINAL_PROMPT: '0' });
for (const n of ['NODE_TEST_CONTEXT', 'WZ_AGENT', 'WZ_SESSION', 'WZ_MODEL', 'WZ_PROCESS', 'WZ_BRANCH']) delete process.env[n];
fs.mkdirSync(path.join(home, '.wizzed'), { recursive: true });
fs.writeFileSync(path.join(home, '.wizzed', 'config.json'), JSON.stringify({ schemaVersion: 1, device: name, projects: [], coordination: { repository } }));
process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const WHO = ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'credential.interactive=false', '-c', 'maintenance.auto=false'];
const run = (program, words, options) => new Promise(done => execFile(program, words, { encoding: 'utf8', windowsHide: true, timeout: 180_000, maxBuffer: 1 << 26, ...options }, (e, stdout, stderr) => done({ exitCode: e ? e.code ?? null : 0, stdout, stderr })));
const git = (cwd, ...words) => run('git', [...WHO, ...words], { cwd });

// The network of this device, which can be cut: a proxy between Git and the host. What goes through is encrypted, so it asks the host itself,
// past the cut, whether the claim has arrived.
//   cut "all": nothing gets through   "before": the look gets through, and the push does not   "after": the push arrives, and its answer is lost
let cut = null, branch = null, passed = 0;
const arrived = async () => (await run('git', [...WHO, 'ls-remote', repository, branch], { cwd: folder, env: { ...process.env, https_proxy: '' } })).stdout.trim() !== '';
const proxy = net.createServer(near => {
  near.on('error', () => {});
  near.once('data', first => {
    const [, host, port] = /^CONNECT ([^:\s]+):(\d+)/.exec(first) ?? [];
    if (!host || cut === 'all' || (cut === 'before' && passed >= 1)) return near.destroy();
    passed++;
    const far = net.connect(+port, host, () => { near.write('HTTP/1.1 200 OK\r\n\r\n'); near.pipe(far); });
    far.on('error', () => near.destroy()); near.on('close', () => far.destroy());
    if (cut !== 'after') return far.pipe(near);
    let last = Promise.resolve();
    far.on('data', d => { last = last.then(async () => { if (near.destroyed) return; if (await arrived()) near.destroy(); else near.write(d); }); }).on('end', () => last.then(() => near.end()));
  });
});

const jobs = {
  // Claims at once, without a look before. `wait`: so many milliseconds after the line came.
  async claim({ claim: { over, ...which }, wait = 0 }) {
    const claim = claimOf({ ...which, device: name, agent: 'any', session: name, branch: 'wz/race' });
    await new Promise(r => setTimeout(r, wait));
    const from = Date.now();
    try { await shared.take(claim, over); shared.settled(claim); return { result: 'won', claimId: claim.claimId, ms: Date.now() - from }; } catch (e) { return { result: e.code ?? String(e.stack), message: e.message, claimId: claim.claimId, ms: Date.now() - from }; }
  },
  async clone({ from, branch: b }) { const at = path.join(folder, 'work'), r = await git(folder, 'clone', '-q', '--branch', b, '--single-branch', from, at); return { ...r, at }; },
  async git({ git: words, at }) { return git(at, ...words); },
  write({ write: file, text }) { fs.writeFileSync(file, text); return {}; },
  exists({ exists: file }) { return { there: fs.existsSync(file) }; },
  async wz({ wz: words, at, env = {} }) {
    const before = ['-r', path.join(__dirname, 'other-clock.js'), '-r', path.join(__dirname, 'fake-scanner.js')], from = Date.now();
    const through = cut ? { https_proxy: `http://127.0.0.1:${proxy.address().port}` } : {};
    const r = await run(process.execPath, [...before, path.join(root, 'core', 'cli.js'), ...words, '--json'], { cwd: at, env: { ...process.env, WZ_SESSION: `session-${name}`, WZ_AGENT: 'any', ...through, ...env } });
    try { const a = JSON.parse(r.stdout); return { ...a, exitCode: r.exitCode, codes: a.errors.map(e => e.code), ms: Date.now() - from }; } catch { return { exitCode: r.exitCode, codes: ['NO_ANSWER'], errors: [{ message: r.stdout + r.stderr }] }; }
  },
  cut({ cut: way, branch: b }) { cut = way; branch = b; passed = 0; return {}; },
};
proxy.listen(0, '127.0.0.1', () => {
  let open = 0, over = false;
  const end = () => { if (over && !open) process.exit(); };
  require('readline').createInterface({ input: process.stdin }).on('line', async line => {
    const { id, ...job } = JSON.parse(line), kind = Object.keys(jobs).find(k => k in job);
    open++;
    let answer; try { answer = await jobs[kind](job); } catch (e) { answer = { failed: e.stack }; }
    process.stdout.write(JSON.stringify({ id, ...answer }) + '\n'); open--; end();
  }).on('close', () => { over = true; end(); });
});
