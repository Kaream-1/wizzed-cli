'use strict';
// A small service with two test accounts, for R3-29, and the forbidden attempts against it as a design asks for them. The attempts run over
// the network against the started copy, never against a stand-in. With a planted gap the service lets one of them through.
const http = require('http'), { createHmac, timingSafeEqual } = require('crypto');
const { design: { attempts: ATTEMPTS } } = require('../schema/defaults.json');

const ACCOUNTS = { 'key-ana': 'ana', 'key-ben': 'ben' }, SECRET = 'for the test only';
const sign = body => createHmac('sha256', SECRET).update(body).digest('hex');

function start(gap) {
  const notes = new Map([['n1', { owner: 'ana', text: 'mine' }], ['n2', { owner: 'ben', text: 'his' }]]), seen = new Set(), paid = [];
  const server = http.createServer((q, a) => {
    const parts = [], end = (code, value = {}) => { a.writeHead(code, { 'content-type': 'application/json' }); a.end(JSON.stringify(value)); };
    q.on('data', d => parts.push(d)).on('end', () => {
      const body = Buffer.concat(parts).toString(), who = ACCOUNTS[q.headers['x-key']], [, kind, id] = q.url.split('/');
      if (kind === 'paid' && q.method === 'POST') {
        const given = Buffer.from(String(q.headers['x-signature'] ?? '')), right = Buffer.from(sign(body));
        if (gap !== 'forged message' && !(given.length === right.length && timingSafeEqual(given, right))) return end(401);
        const message = JSON.parse(body);
        if (gap !== 'repeated message' && seen.has(message.id)) return end(200, { again: true });
        seen.add(message.id); paid.push(message);
        return end(200);
      }
      if (kind === 'sum') return end(200, { sum: paid.reduce((n, m) => n + m.amount, 0) });
      if (!who) return end(401);
      const note = notes.get(id), does = { GET: 'read', PUT: 'change', DELETE: 'delete' }[q.method];
      if (!note || (note.owner !== who && gap !== does)) return end(404); // The same answer for "not yours" and "not there".
      if (does === 'change') note.text = body;
      if (does === 'delete') notes.delete(id);
      return end(200, does === 'read' ? { text: note.text } : {});
    });
  });
  // Some computers give out ports that `fetch` refuses ("bad port", such as 6000). Then another one.
  const listen = async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const refused = await fetch(`http://127.0.0.1:${server.address().port}/sum`).then(() => false, e => e.cause?.message === 'bad port');
    if (refused) { await new Promise(r => server.close(r)); await listen(); }
  };
  return listen().then(() => ({ address: `http://127.0.0.1:${server.address().port}`, stop: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) }));
}

// Which attempts got through at a started copy: some of ATTEMPTS.
async function attempt(address) {
  const as = (key, method, id, body) => fetch(`${address}/notes/${id}`, { method, body, headers: { 'x-key': key } }), through = [];
  const text = async () => { const r = await as('key-ben', 'GET', 'n2'); return r.ok ? (await r.json()).text : null; }, sum = async () => (await (await fetch(`${address}/sum`)).json()).sum;
  const send = (message, signature) => { const body = JSON.stringify(message); return fetch(`${address}/paid`, { method: 'POST', body, headers: { 'x-signature': signature ?? sign(body) } }); };
  // The owner can do each of these, so a refusal below is no accident.
  if (await text() !== 'his' || !(await as('key-ana', 'GET', 'n1')).ok) throw new Error('The service does not work at all');
  if ((await as('key-ana', 'GET', 'n2')).ok) through.push('read');
  await as('key-ana', 'PUT', 'n2', 'changed'); if (await text() !== 'his') through.push('change');
  await as('key-ana', 'DELETE', 'n2'); if (await text() === null) through.push('delete');
  await send({ id: 'm0', amount: 100 }, 'no signature'); if (await sum() !== 0) through.push('forged message');
  const before = await sum(); await send({ id: 'm1', amount: 5 }); await send({ id: 'm1', amount: 5 }); if (await sum() !== before + 5) through.push('repeated message');
  return through;
}

module.exports = { ATTEMPTS, start, attempt };
