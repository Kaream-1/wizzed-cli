'use strict';
// The pages of the component in the browser that Wizzed brings. Several commands go to it at once, because each start costs time.
const fs = require('fs'), http = require('http'), path = require('path');
const { engine } = require('../common/engine.js');
const { HOST, listen, run } = require('../common/product.js');

const STARTS = 3;
// A browser on Windows that is closed while it still starts writes a warning into its own folder, and wz then refuses it as damaged.
const OPEN_AT_LEAST = 4_000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm' };

// Finished pages in a folder, given out as they are.
async function serve(folder) {
  const root = fs.realpathSync(folder), fileFor = address => {
    const at = path.join(root, decodeURIComponent(address)), tries = [at, path.join(at, 'index.html'), `${at}.html`];
    return tries.find(f => (f === root || f.startsWith(root + path.sep)) && fs.statSync(f, { throwIfNoEntry: false })?.isFile());
  };
  const server = http.createServer((request, response) => {
    let file;
    try { file = fileFor(new URL(request.url, 'http://localhost').pathname); } catch { /* an address that cannot be read */ }
    if (!file) return response.writeHead(404).end('Not found');
    response.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream' }); fs.createReadStream(file).pipe(response);
  });
  return { address: `http://${HOST}:${await listen(server)}`, close: () => { server.closeAllConnections(); server.close(); } };
}

const SIZES = { desk: ['1280', '800'], phone: ['320', '640'] }; // 320 wide: the width that WCAG 2.2 names in 1.4.10.

// Calls work(ask, address). ask(commands) gives the answer to each command, in the same order.
async function withPages(folder, { site, pages }, work) {
  const place = site.folder ? await serve(path.join(folder, site.folder)) : await run(site, folder, pages[0]);
  const own = ['--session', `wz-interface-${process.pid}`, '--init-script', path.join(__dirname, 'record.js')];
  const close = () => engine('browser', [...own, 'close'], { accept: [0, 1] }).catch(() => {});
  let since = null;
  const ask = async (commands, starts = STARTS) => {
    const answers = JSON.parse((await engine('browser', [...own, 'batch', '--bail', '--json', '--omit-command'], { input: JSON.stringify(commands), accept: [0, 1] })).stdout);
    const failed = answers.find(a => !a.success);
    since ??= performance.now();
    // On a busy computer the browser sometimes does not start in time. Nothing was opened then, so it is started again; no other failure is repeated.
    if (failed?.index === 0 && starts > 1 && /^Auto-launch failed\b/.test(failed.error)) { await close(); return ask(commands, starts - 1); }
    if (failed) throw new Error(`the browser: ${commands[failed.index].slice(0, 2).join(' ').slice(0, 120)}: ${failed.error}`);
    return answers.map((a, i) => commands[i][0] === 'eval' ? a.result.result : a.result);
  };
  try { return await work(commands => ask(commands), place.address); } finally {
    if (since !== null) await new Promise(r => setTimeout(r, OPEN_AT_LEAST - (performance.now() - since)));
    await close(); place.close();
  }
}

module.exports = { withPages, SIZES };
