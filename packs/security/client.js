'use strict';
// Asks one product and nobody else: each request goes to its own address, and no redirect is followed.
const http = require('http'), https = require('https');

const WAIT = 20_000, MOST = 2_000_000, FOREIGN = 'https://wz-foreign.invalid';

// ask(place, { method, headers, body }) → { at, status, headers, cookies, text, type }. The path is sent as it is written, also "/../x" and "/%".
function clientFor(origin, { closed = () => false } = {}) {
  const base = new URL(origin), { request } = base.protocol === 'https:' ? https : http;
  let asked = 0;
  const ask = (place, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    if (!place.startsWith('/') || closed(place)) return reject(new Error(`${place} is off limits`));
    asked++;
    const data = body === undefined ? undefined : Buffer.from(body);
    const sent = request({ protocol: base.protocol, hostname: base.hostname.replace(/^\[|\]$/g, ''), port: base.port, path: place, method, agent: false, timeout: WAIT, headers: { accept: 'text/html,application/json;q=0.9,*/*;q=0.8', ...headers, ...data && { 'content-length': data.length } } }, r => {
      const parts = []; let size = 0;
      r.on('data', d => { size += d.length; if (size <= MOST) parts.push(d); else r.destroy(); });
      r.on('error', reject); r.on('close', () => resolve({ at: place, status: r.statusCode, headers: r.headers, cookies: (r.headers['set-cookie'] ?? []).map(cookie), text: Buffer.concat(parts).toString('utf8'), type: (r.headers['content-type'] ?? '').toLowerCase() }));
    });
    sent.on('timeout', () => sent.destroy(new Error(`no answer within ${WAIT / 1000} seconds`)));
    sent.on('error', e => reject(new Error(`${method} ${place}: ${e.message}`)));
    sent.end(data);
  });
  return { origin: base.origin, secure: base.protocol === 'https:', ask, count: () => asked };
}

function cookie(line) {
  const [first, ...more] = line.split(';').map(p => p.trim()), cut = first.indexOf('='), has = new Map(more.map(p => { const [k, v = ''] = p.split('='); return [k.trim().toLowerCase(), v.trim()]; }));
  return { name: first.slice(0, cut), value: first.slice(cut + 1), httpOnly: has.has('httponly'), secure: has.has('secure'), sameSite: (has.get('samesite') ?? '').toLowerCase(), gone: has.get('max-age') === '0' || Date.parse(has.get('expires') ?? '') < Date.now() };
}

// What a cookie lacks. `signsIn`: it was given at a sign-in, otherwise its name has to tell.
const SESSION = /sess|sid\b|auth|token|jwt|login/i;
function open(c, signsIn = SESSION.test(c.name)) {
  if (c.gone) return [];
  return [
    ...signsIn && !c.httpOnly ? ['"HttpOnly", so a script on the page can read it'] : [],
    ...!c.secure ? ['"Secure", so it also travels without encryption'] : [],
    ...!c.sameSite ? ['"SameSite", so the browser decides which foreign pages may use it'] : [],
  ].map(what => `the cookie "${c.name}" lacks ${what}`);
}

module.exports = { clientFor, open, FOREIGN };
