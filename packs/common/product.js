'use strict';
// Starts the product of a component on this computer, for the checks of all packs.
const net = require('net');
const { start } = require('../../core/process.js');

const WAIT = 60_000, HOST = '127.0.0.1';

// Ports that browsers and fetch never open (https://fetch.spec.whatwg.org/#port-blocking). Some computers give them out as free ones.
const REFUSED = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);
const once = server => new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, HOST, () => resolve(server.address().port)); });
async function listen(server) {
  for (;;) { const port = await once(server); if (!REFUSED.has(port)) return port; await new Promise(r => server.close(r)); }
}

async function freePort() { const s = net.createServer(), port = await listen(s); await new Promise(r => s.close(r)); return port; }

// The product itself. It counts as started once it answers, whatever the answer is.
// `more`: variables for the product alone.
async function run({ run: words, address }, folder, first, more = {}) {
  const port = address ? null : await freePort(), at = address ?? `http://${HOST}:${port}`, said = [], { WZ_ENGINES, ...env } = process.env;
  const child = start(words.map(w => w.replaceAll('{port}', port)), { cwd: folder, env: { ...env, ...more } });
  let ended = null;
  child.on('error', e => { ended = e.message; }); child.on('exit', code => { ended ??= `ended with ${code}`; });
  for (const s of [child.stdout, child.stderr]) s.on('data', d => said.push(d));
  const close = () => { child.kill(); child.stdout.destroy(); child.stderr.destroy(); child.unref(); };
  for (const until = Date.now() + WAIT; ;) {
    if (ended === null) try { await fetch(at + first, { signal: AbortSignal.timeout(5000), redirect: 'manual' }); return { address: at, close }; } catch { /* not yet */ }
    if (ended !== null || Date.now() > until) { close(); throw new Error(`"${words.join(' ')}" ${ended ?? `gave no answer at ${at} within ${WAIT / 1000} seconds`}: ${Buffer.concat(said).toString('utf8').trim().slice(-500)}`); }
    await new Promise(r => setTimeout(r, 200));
  }
}

module.exports = { HOST, listen, run };
