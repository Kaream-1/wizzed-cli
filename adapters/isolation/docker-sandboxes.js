'use strict';
// Docker Sandboxes: each place is a small virtual machine of its own, and the filter for the network runs outside of it (docs/adr/0058). No folder of the
// device is given to it. This file never starts the service of sbx: it would belong to the run that started it, and end with it.
const fs = require('fs'), os = require('os'), path = require('path');
const { randomBytes } = require('crypto');
const { capture } = require('../../core/process.js');

const HOME = '/home/agent', GATE = 'http://gateway.docker.internal:3128';
// The kit of the agent brings its program. The other one brings no agent and no sign-in.
const KITS = { session: 'claude', install: 'shell', check: 'shell' };
// An image of its own takes the place of the whole kit, also of the program of the agent. So wz puts that into the image (Spec 05: the file names the tools of the project only).
const PROGRAM = '/home/agent/.local/bin/claude', ADDED = `\n\nUSER root\nCOPY --from=wz-agent --chmod=755 program /usr/local/bin/${path.posix.basename(PROGRAM)}\nUSER agent\n`;
const SIZE = ['--memory', '4g', '--cpus', '2'];

async function sbx(words, { env, seconds = 60 }) {
  let r;
  try { r = await capture(['sbx', '--no-input', ...words], { cwd: os.tmpdir(), env, input: '', timeout: seconds * 1000 }); } catch (e) { throw new Error(`sbx could not be started: ${e.message}`); }
  if (r.exitCode === 0) return r.stdout;
  throw new Error(`"sbx ${words.slice(0, 2).join(' ')}" ended with ${r.exitCode ?? r.signal}: ${r.stderr.trim().split('\n').slice(0, 3).join(' ').slice(0, 400)}`);
}
const json = async (words, more) => JSON.parse(await sbx([...words, '--json'], more));

async function state({ env }) {
  const not = (reason, hint, version = null) => ({ ready: false, version, reason, hint });
  let version;
  try { version = (await sbx(['version'], { env })).match(/v?(\d+\.\d+\.\d+)/)?.[1] ?? 'unknown'; } catch { return not('Docker Sandboxes (sbx) is not here', 'Install Docker Sandboxes'); }
  try { if ((await json(['daemon', 'status'], { env })).status !== 'running') return not('the service of Docker Sandboxes does not run', 'Run "sbx ls" in a terminal of your own', version); } catch (e) { return not(e.message, null, version); }
  try { await sbx(['ls'], { env }); } catch (e) { return not(/not signed in/.test(e.message) ? 'nobody is signed in to Docker' : e.message, 'Run "sbx login" in a terminal of your own', version); }
  return { ready: true, version, reason: null, hint: null };
}

// A kit allows addresses of its own. What wz did not name is refused by name: a refusal counts more than a yes.
async function make({ name, purpose, image, addresses, env }) {
  await sbx(['create', '--name', name, '--skills', 'off', ...SIZE, '--static-mcp', 'none', '--no-progress', ...(image ? ['-t', image, '--pull', 'never'] : []), KITS[purpose]], { env, seconds: 1500 });
  const rules = (await json(['policy', 'ls', name], { env })).rules.filter(r => r.resource_type === 'network' && r.decision === 'allow' && r.status === 'active');
  const more = rules.flatMap(r => r.resources).filter(a => !addresses.includes(a));
  if (more.length) await sbx(['policy', 'deny', 'network', '--sandbox', name, more.join(',')], { env });
  if (addresses.length) await sbx(['policy', 'allow', 'network', '--sandbox', name, addresses.join(',')], { env });
}

const words = (name, list, { cwd, env = {} }) => ['sbx', '--no-input', 'exec', '-i', '--no-progress', ...(cwd ? ['-w', cwd] : []), ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), name, ...list];

// A name is refused when it is looked up, so it has no port. The machine also looks for each name with its own ending.
async function refusals(name, { env }) {
  const own = `.${name}.docker.internal`, counts = new Map();
  for (const b of (await json(['policy', 'log', name, '--limit', '0'], { env })).blocked ?? []) {
    const address = b.host.endsWith(own) ? b.host.slice(0, -own.length) : b.host, was = counts.get(address) ?? { address, count: 0, reason: b.reason };
    counts.set(address, { ...was, count: was.count + b.count });
  }
  return [...counts.values()];
}

// Ends every program of the account in there. The call ends itself with them, so its exit code says nothing.
const still = async (name, { env }) => { await capture(words(name, ['sh', '-c', 'kill -9 -1'], {}), { cwd: os.tmpdir(), env, input: '', timeout: 30_000 }); };

const end = async (name, { env }) => { await sbx(['rm', '--force', name], { env, seconds: 120 }); };
async function hasImage(tag, { env }) {
  const [name, mark] = tag.split(':');
  return (await sbx(['template', 'ls'], { env })).split('\n').some(l => { const [n, m] = l.trim().split(/\s+/); return n?.replace(/^docker\.io\/library\//, '') === name && m === mark; });
}

// The program as the kit brings it, out of a place that reaches nothing and is removed at once.
async function program(folder, { env }) {
  const name = `wz-program-${randomBytes(6).toString('hex')}`;
  try {
    await make({ name, purpose: 'session', image: null, addresses: [], env });
    const real = (await capture(words(name, ['readlink', '-f', PROGRAM], {}), { cwd: os.tmpdir(), env, input: '', timeout: 60_000 })).stdout.trim();
    if (!real.startsWith('/')) throw new Error(`the program of the agent is not at ${PROGRAM}`);
    await sbx(['cp', `${name}:${real}`, path.join(folder, 'program')], { env, seconds: 300 });
  } finally { await end(name, { env }).catch(() => {}); }
}

// Built by Docker on this device, and then given to the sandboxes as a file.
async function build({ folder, file, tag, env, seconds }) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-image-')), tar = path.join(out, 'image.tar'), agent = path.join(out, 'agent'), whole = path.join(out, 'whole');
  const docker = async list => { const r = await capture(['docker', ...list], { cwd: folder, env, input: '', timeout: seconds * 1000 }); if (r.exitCode !== 0) throw new Error(`"docker ${list[0]}" ended with ${r.exitCode ?? r.signal}: ${r.stderr.trim().slice(-400)}`); };
  try {
    fs.mkdirSync(agent);
    await program(agent, { env });
    fs.writeFileSync(whole, fs.readFileSync(path.join(folder, file), 'utf8') + ADDED);
    await docker(['build', '--quiet', '-t', tag, '-f', whole, '--build-context', `wz-agent=${agent}`, folder]);
    await docker(['save', '-o', tar, tag]);
    await sbx(['template', 'load', tar], { env, seconds });
  } finally { fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
}

// The service that opens a page on the device. The address in the question is none, so nothing opens; an answer about the address says that it is open.
const browser = `r=$(curl -sS -m 8 --noproxy '*' -X POST ${GATE}/_sbx/browser-open -H 'Content-Type: application/json' -d '{"url":"wz-no-address"}') || { echo unknown; return; }
case "$r" in *disabled*) echo no ;; *) echo yes ;; esac`;
// The question goes straight to a name server outside, as bytes, because no program for it is sure to be there.
const server = `command -v python3 >/dev/null 2>&1 || { echo unknown; return; }
python3 -c 'import socket
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.settimeout(4)
try:
 s.sendto(b"\\x11\\x22\\x01\\x00\\x00\\x01\\x00\\x00\\x00\\x00\\x00\\x00\\x07example\\x03com\\x00\\x00\\x01\\x00\\x01",("1.1.1.1",53));d=s.recv(512);print("yes" if d[:2]==b"\\x11\\x22" and d[3]&15==0 and d[7]>0 else "no")
except OSError: print("no")'`;

module.exports = {
  id: 'docker-sandboxes', name: 'Docker Sandboxes', system: `linux-${process.arch}`, home: HOME, hosts: ['host.docker.internal', 'gateway.docker.internal'], mounts: ['/etc/resolv.conf'],
  waysOut: {
    browser: { what: 'an address can be opened in the browser of this device ("sbx settings set browser.enabled false" closes that)', text: browser },
    server: { what: 'a name server outside can be asked directly', text: server },
  },
  state, make, words, refusals, still, end, hasImage, build,
};
