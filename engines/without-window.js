'use strict';
// node engines/without-window.js <agent-browser.exe> <words…>     only on Windows, named by the start words of the engine "browser"
// agent-browser leaves its work to a helper that goes on in the background, and starts that helper without any console. Windows then gives
// the browser, a console program, a new one, and it appears on the screen. So the helper is started here first, with a console that
// nobody sees and that the browser inherits. agent-browser finds it there and uses it, as it uses one of its own.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), net = require('net'), path = require('path');

const KEEP = '--keep', WAIT = 20_000, PAUSE = 50;
// The words that agent-browser answers without a helper.
const ALONE = new Set(['close', 'quit', 'exit', 'install', 'upgrade', 'doctor', 'dashboard', 'profiles', 'skills', 'plugin', 'plugins', 'mcp', 'session']);
const FOLDER = path.join(process.env.USERPROFILE ?? '', '.agent-browser');
const pause = ms => new Promise(r => setTimeout(r, ms));

const answers = port => new Promise(resolve => {
  const s = net.connect({ host: '127.0.0.1', port }), end = is => { s.destroy(); resolve(is); };
  s.on('connect', () => end(true)).on('error', () => end(false)).setTimeout(1000, () => end(false));
});
async function ready(session) {
  let port;
  try { port = +fs.readFileSync(path.join(FOLDER, `${session}.port`), 'utf8'); } catch { return false; }
  return port > 0 && port < 65536 && await answers(port);
}

const sessionOf = words => { const at = words.indexOf('--session'); return (at < 0 ? words.find(w => w.startsWith('--session='))?.slice(10) : words[at + 1]) || process.env.AGENT_BROWSER_SESSION || 'default'; };
// Up to the version and the help, and to the commands that need no browser. A word it does not know gets a helper, which costs only time.
const needsHelper = words => words.length > 0 && !words.some(w => ['--version', '-V', '--help', '-h'].includes(w)) && !words.some(w => ALONE.has(w));

// Keeps the helper: Node ends what it started when it ends itself, so this process stays as long as the helper does.
function keep([program, session]) {
  const env = { ...process.env, AGENT_BROWSER_DAEMON: '1', AGENT_BROWSER_SESSION: session };
  spawn(program, [], { env, stdio: 'ignore', windowsHide: true }).on('error', () => { process.exitCode = 1; });
}

async function main([program, ...words]) {
  const session = sessionOf(words);
  if (needsHelper(words) && /^[\w-]+$/.test(session) && !await ready(session)) {
    spawn(process.execPath, [__filename, KEEP, program, session], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    for (const until = Date.now() + WAIT; Date.now() < until && !await ready(session);) await pause(PAUSE);
    // agent-browser writes this beside a helper of its own, and replaces a helper without it.
    fs.mkdirSync(FOLDER, { recursive: true }); fs.writeFileSync(path.join(FOLDER, `${session}.config`), '{"debug":false}');
  }
  const r = spawnSync(program, words, { stdio: 'inherit', windowsHide: true });
  if (r.error) console.error(r.error.message);
  process.exitCode = r.status ?? 1;
}

const [first, ...rest] = process.argv.slice(2);
if (first === KEEP) keep(rest); else main([first, ...rest]);
