'use strict';
// Step 1 of R6-33: looks at the running product from outside and attacks nothing. Only requests that any visitor could send.
const { randomBytes } = require('crypto');
const { open, FOREIGN } = require('./client.js');

// Files that nobody outside may read, known by their content: many products answer every address with the same page.
const ENV = /^\s*(export\s+)?[A-Z][A-Z0-9_]*\s*=/m, FILES = {
  '/.env': ENV, '/.env.local': ENV, '/.env.production': ENV, '/.env.backup': ENV,
  '/.git/config': /^\[core\]/m, '/.git/HEAD': /^(ref: refs\/|[0-9a-f]{40}\s*$)/, '/.svn/entries': /^\d+\s/, '/.npmrc': /_authToken|^registry\s*=/m, '/.htpasswd': /^[^\s:<]+:[$\w{]/m, '/.aws/credentials': /aws_access_key_id/i,
  '/.DS_Store': /^\0\0\0\x01Bud1/, '/id_rsa': /PRIVATE KEY/, '/config.php.bak': /<\?php/, '/wp-config.php.bak': /<\?php/, '/web.config': /<configuration/i,
  '/backup.sql': /(CREATE TABLE|INSERT INTO)/i, '/dump.sql': /(CREATE TABLE|INSERT INTO)/i, '/docker-compose.yml': /^services:/m, '/Dockerfile': /^FROM\s/m,
  '/package.json': /"(dependencies|scripts)"\s*:/, '/wizzed.json': /"schemaVersion"/, '/security.json': /"schemaVersion"/, '/target.json': /"whyAllowed"/, '/phpinfo.php': /phpinfo\(\)|PHP Version/, '/server-status': /Apache Server Status/, '/actuator/env': /"propertySources"/, '/debug/pprof/': /profile\?debug=/,
};
// What the inside of a program looks like when it gets out.
const INSIDE = [[/\bat (?:async )?(?:[\w$.<>[\] ]+ \()?(?:node:|file:|[A-Za-z]:\\|\/)[^\s()]*:\d+:\d+/, 'the lines of the program where it failed'], [/Traceback \(most recent call last\)/, 'the lines of the program where it failed'], [/\bat [\w$.]+\([\w$]+\.(?:java|kt|scala):\d+\)/, 'the lines of the program where it failed'],
  [/(?:Fatal error|Warning|Notice|Uncaught \w+)\b.{0,300} in \S+\.php\b/s, 'the lines of the program where it failed'], [/goroutine \d+ \[/, 'the lines of the program where it failed'], [/\bat [\w.`<>]+\(.*\) in \S+:line \d+/, 'the lines of the program where it failed'],
  [/SQLSTATE\[|ORA-\d{5}|You have an error in your SQL syntax|SQLITE_ERROR|syntax error at or near/, 'the words of its database'], [/Werkzeug Debugger|DEBUG = True|Whoops, looks like something went wrong/, 'a page for developers']];
const inside = text => INSIDE.find(([form]) => form.test(text))?.[1] ?? null;

const policy = header => new Map([header ?? []].flat().join(',').split(/[;,]/).map(d => d.trim().split(/\s+/)).filter(([name]) => name).map(([name, ...values]) => [name.toLowerCase(), values.map(v => v.toLowerCase())]));
function headers(r, secure) {
  const faults = [], notes = [], csp = policy(r.headers['content-security-policy']), scripts = csp.get('script-src') ?? csp.get('default-src');
  if (!r.type.includes('html')) return { faults, notes };
  if (!scripts) faults.push('has no "Content-Security-Policy" that limits scripts, so a script that somebody smuggles in runs');
  else if (scripts.includes('*') || (scripts.includes("'unsafe-inline'") && !scripts.some(s => /^'(nonce-|sha\d+-|strict-dynamic)/.test(s)))) faults.push(`has a "Content-Security-Policy" that lets every script run (${scripts.join(' ')})`);
  if (!csp.has('frame-ancestors') && !/^(deny|sameorigin)$/i.test(r.headers['x-frame-options'] ?? '')) faults.push('can be shown inside a foreign page: neither "frame-ancestors" nor "X-Frame-Options" forbids it');
  if ((r.headers['x-content-type-options'] ?? '').toLowerCase() !== 'nosniff') faults.push('lacks "X-Content-Type-Options: nosniff", so a browser may take a file for a script');
  if (secure && !/max-age=\s*"?[1-9]/i.test(r.headers['strict-transport-security'] ?? '')) faults.push('lacks "Strict-Transport-Security", so the first visit can go without encryption');
  for (const name of ['server', 'x-powered-by', 'x-aspnet-version']) if (/\d/.test(r.headers[name] ?? '')) notes.push(`tells its version: ${name}: ${r.headers[name]}`);
  return { faults, notes };
}

// { faults, notes, last }, each line "<place>: <text>"
async function observe(client, pages, closed = () => false) {
  const faults = [], notes = [], looked = [], say = (list, at, texts) => list.push(...texts.map(t => `${at}: ${t}`)), ask = async (at, more) => closed(at) ? null : client.ask(at, more);
  for (const at of pages) {
    const r = await ask(at); if (!r) { notes.push(`${at}: is off limits, so it was not looked at`); continue; }
    if (r.status >= 400) { faults.push(`${at}: answers ${r.status}, so it could not be looked at`); continue; }
    looked.push(at);
    const h = headers(r, client.secure); say(faults, at, h.faults); say(notes, at, h.notes); say(faults, at, r.cookies.flatMap(c => open(c)));
    const from = await client.ask(at, { headers: { origin: FOREIGN } }), none = await client.ask(at, { headers: { origin: 'null' } });
    const lets = [[from, FOREIGN], [none, 'null']].some(([a, origin]) => a.headers['access-control-allow-origin'] === origin && a.headers['access-control-allow-credentials'] === 'true');
    if (lets) faults.push(`${at}: lets every foreign page read its answer with the sign-in of the visitor (Access-Control-Allow-Origin repeats who asks)`);
  }
  if (!looked.length) throw new Error(`none of the pages could be looked at: ${[...faults, ...notes].join('; ')}`);
  for (const [at, form] of Object.entries(FILES)) { const r = await ask(at); if (r?.status === 200 && form.test(r.text)) faults.push(`${at}: everybody can read this file`); }
  for (const at of [`/wz-${randomBytes(6).toString('hex')}`, ...pages.map(p => `${p.split('?')[0].replace(/\/$/, '')}/wz-none`), '/%', '/%00']) {
    const r = await ask(at).catch(() => null), says = r && inside(r.text);
    if (says) faults.push(`${at.startsWith('/wz-') ? 'an address that does not exist' : at}: the error page shows ${says}`);
  }
  return { faults: [...new Set(faults)], notes: [...new Set(notes)], last: `step 1, observing: ${looked.length} ${looked.length === 1 ? 'page' : 'pages'}, headers, cookies, ${Object.keys(FILES).length} files that nobody may read, error pages and answers to foreign pages` };
}

module.exports = { observe, headers, inside, FILES };
