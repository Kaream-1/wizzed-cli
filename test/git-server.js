'use strict';
// A Git server for a folder of bare repositories, as Git hosts offer it: Git's own program behind HTTP on this computer. Its connection can be cut.
//   server.cut = null       everything works
//   server.cut = 'before'   a push is cut off before it reaches the repository
//   server.cut = 'after'    a push is done, and the answer is lost
//   server.cut = 'all'      nothing gets through
const assert = require('assert'), fs = require('fs'), http = require('http'), path = require('path');
const { spawn, execFileSync } = require('child_process');

const { makeDevices } = require('./devices.js');

async function gitServer(t, folder) {
  const program = path.join(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), 'git-http-backend');
  const server = http.createServer((request, response) => {
    const { pathname, search } = new URL(request.url, 'http://x'), sends = request.method === 'POST' && pathname.endsWith('/git-receive-pack');
    if (server.cut === 'all' || (server.cut === 'before' && sends)) return request.socket.destroy();
    const child = spawn(program, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.receivepack', GIT_CONFIG_VALUE_0: 'true',
      GIT_PROJECT_ROOT: folder, GIT_HTTP_EXPORT_ALL: '1', PATH_INFO: decodeURIComponent(pathname), QUERY_STRING: search.slice(1), REQUEST_METHOD: request.method, CONTENT_TYPE: request.headers['content-type'] ?? '',
      HTTP_CONTENT_ENCODING: request.headers['content-encoding'] ?? '', GIT_PROTOCOL: request.headers['git-protocol'] ?? '', REMOTE_ADDR: '127.0.0.1' } });
    const parts = [];
    request.pipe(child.stdin).on('error', () => {});
    child.stdout.on('data', d => parts.push(d));
    child.on('close', () => {
      if (sends) server.pushes++;
      if (server.cut === 'after' && sends) return request.socket.destroy();
      const all = Buffer.concat(parts), end = all.indexOf('\r\n\r\n'), head = Object.fromEntries(all.subarray(0, end).toString().split('\r\n').map(l => l.split(/: (.*)/)));
      const { Status, ...headers } = head;
      response.writeHead(parseInt(Status ?? '200', 10), headers).end(all.subarray(end + 4));
    });
  });
  server.cut = null; server.pushes = 0;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  server.of = name => `http://127.0.0.1:${server.address().port}/${name}`;
  return server;
}

// Devices whose coordination repository lies behind this server.
async function networked(t, names) {
  const made = makeDevices(t, names), server = await gitServer(t, made.folder);
  for (const d of made.devices) {
    const file = path.join(d.home, '.wizzed', 'config.json'), config = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...config, coordination: { repository: server.of('coordination.git') } }));
  }
  return { ...made, server };
}
const is = (r, exitCode, ...codes) => { assert.deepEqual([r.exitCode, ...r.codes], [exitCode, ...codes], JSON.stringify(r.errors)); return r; };

module.exports = { gitServer, networked, is };
