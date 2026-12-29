'use strict';
// The pages of the program: node web/server.js [port] [folder]
const http = require('http'), fs = require('fs'), path = require('path');
const { randomUUID } = require('crypto');
const PEOPLE = { ana: 'worker', olga: 'office', bert: 'boss' }, folder = process.argv[3] ?? 'data', SIGNED = path.join(folder, 'signed.json');
fs.mkdirSync(folder, { recursive: true });
// Who is signed in, also after the program was ended and started again.
const signed = new Map(fs.existsSync(SIGNED) ? JSON.parse(fs.readFileSync(SIGNED, 'utf8')) : []), keep = () => fs.writeFileSync(SIGNED, JSON.stringify([...signed]));
const api = require('../api/hours.js')(folder), report = require('../export/file.js');
const isMonth = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m), isDay = d => isMonth(d.slice(0, 7)) && /^.{7}-\d\d$/.test(d) && new Date(`${d}T00:00:00Z`).getUTCDate() === Number(d.slice(8));
const safe = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), page = (title, ...body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><h1>${title}</h1>${body.join('\n')}</html>`;
const form = (to, button, inner = '') => `<form method="post" action="${to}">${inner}<button>${button}</button></form>`, field = (name, label, value = '') => `<label>${label} <input name="${name}" value="${safe(value)}"></label>`, home = '<p><a href="/">Back to the start</a></p>';

const routes = {
  'GET /': ({ me }) => !me ? page('Hours', form('/sign-in', 'Sign in', field('name', 'Your name')))
    : me.role === 'worker' ? page('Your hours', `<ul>${api.of(me.name).map(e => `<li>${safe(e.day)}: ${safe(e.hours)} hours ${form(`/remove/${e.day}`, 'Remove')}</li>`).join('')}</ul>`, '<p><a href="/day">Enter a day</a></p>', form('/sign-out', 'Sign out'))
    : page('Reports', form('/report', 'Show the month', field('month', 'Month, such as 2026-11')), form('/sign-out', 'Sign out')),
  'POST /sign-in': ({ given, set }) => {
    const name = given.name.trim().toLowerCase();
    if (!name) return page('Your name is missing', '<p>Write your name, then press "Sign in".</p>', home);
    if (!Object.hasOwn(PEOPLE, name)) return page('Not known', `<p>Nobody here is called "${safe(given.name)}". Ask the office for your name.</p>`, home);
    const key = randomUUID(); signed.set(key, { name, role: PEOPLE[name] }); set(key); keep(); return '/';
  },
  'POST /sign-out': ({ key }) => { signed.delete(key); keep(); return '/'; },
  'GET /day': () => page('Which day?', form('/day', 'Next', field('day', 'Day, such as 2026-11-30')), home),
  'POST /day': ({ given }) => isDay(given.day.trim()) ? `/time/${given.day.trim()}` : page('That is no day', `<p>"${safe(given.day)}" is no day. Write it like 2026-11-30.</p>`, '<p><a href="/day">Try again</a></p>', home),
  'GET /time/': ({ rest: day }) => !isDay(day) ? '/day' : page('How long?', `<p>Day: ${safe(day)}</p>`, form(`/time/${day}`, 'Save', field('hours', 'Hours')), '<p><a href="/day">Another day</a></p>', home),
  'POST /time/': ({ me, rest: day, given }) => {
    const hours = Number(given.hours.trim().replace(',', '.')), before = api.of(me.name).find(e => e.day === day);
    if (!isDay(day)) return '/day';
    if (!(hours > 0 && hours <= 24)) return page('That is no time', `<p>"${safe(given.hours)}" does not fit. Write a number above 0 and up to 24, such as 7.5.</p>`, `<p><a href="/time/${day}">Try again</a></p>`, home);
    if (before && before.hours !== hours) return page('Not saved', `<p>You have entered ${safe(day)} already, with ${safe(before.hours)} hours, so nothing was changed. To correct it, remove the day from your list and enter it again.</p>`, '<p><a href="/day">Another day</a></p>', home);
    if (!before) api.add({ name: me.name, day, hours });
    return page('Saved', `<p>${safe(day)}: ${hours} hours</p>`, home);
  },
  'POST /remove/': ({ me, rest: day }) => page('Removed', `<p>${safe(day)} is no longer in your list.${api.remove(me.name, day).map(e => ` It had ${safe(e.hours)} hours.`).join('')}</p>`, `<p><a href="/time/${safe(day)}">Enter it again</a></p>`, home),
  'POST /report': ({ given }) => isMonth(given.month.trim()) ? `/report/${given.month.trim()}` : page('That is no month', `<p>"${safe(given.month)}" is no month. Write it like 2026-11.</p>`, home),
  'GET /report/': ({ rest }) => {
    const rows = api.month(rest);
    if (!rows.length) return page('Nothing there', `<p>Nobody entered hours for ${safe(rest)}.</p>`, home);
    return page(`Report ${safe(rest)}`, `<ul>${rows.map(r => `<li>${safe(r.name)}, ${safe(r.day)}: ${safe(r.hours)}</li>`).join('')}</ul>`, `<p>Total: ${Math.round(rows.reduce((n, r) => n + r.hours, 0) * 100) / 100} hours</p>`, form(`/file/${rest}`, 'Make the file'), home);
  },
  'POST /file/': ({ rest }) => { report.write(folder, rest, api.month(rest)); return `/file/${rest}`; },
  'GET /file/': ({ rest }) => fs.existsSync(path.join(folder, 'reports', `${rest}.csv`)) ? page('The file is ready', `<p><a href="/get/${rest}">Download ${safe(rest)}.csv</a></p>`, home) : page('Not ready yet', '<p>The file is being made. Come back in a minute.</p>', home),
  'GET /get/': ({ rest }) => ({ text: fs.readFileSync(path.join(folder, 'reports', `${rest}.csv`), 'utf8'), name: `${rest}.csv` }),
};
const OPEN = ['GET /', 'POST /sign-in'];

const server = http.createServer(async (ask, answer) => {
  let body = ''; for await (const part of ask) body += part;
  const [, first, rest] = /^\/([^/?]*)\/?([\w-]*)/.exec(ask.url), name = `${ask.method} /${first}${rest ? '/' : ''}`, key = /key=([\w-]+)/.exec(ask.headers.cookie ?? '')?.[1], me = signed.get(key), given = Object.fromEntries(new URLSearchParams(body));
  const send = (code, text, more = {}) => answer.writeHead(code, { 'content-type': 'text/html; charset=utf-8', ...more }).end(text), more = {};
  try {
    if (!routes[name]) return send(404, page('Not there', home));
    if (!me && !OPEN.includes(name)) return ask.method === 'GET' || first === 'sign-out' ? send(303, '', { location: '/' }) : send(200, page('You are signed out', '<p>Nothing was saved or changed. Sign in, then do it again.</p>', '<p><a href="/">Sign in</a></p>'));
    const r = routes[name]({ me, key, rest, given, set: k => { more['set-cookie'] = `key=${k}; Path=/; HttpOnly`; } });
    if (r.text !== undefined) return send(200, r.text, { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="${r.name}"` });
    return r.startsWith('/') ? send(303, '', { ...more, location: r }) : send(200, r, more);
  } catch (e) { console.error(e); send(500, page('Something went wrong', '<p>Nothing was saved. Try it again.</p>', home)); }
});
server.listen(Number(process.argv[2] ?? 8080), '127.0.0.1', () => console.log(`Open http://127.0.0.1:${server.address().port}`));
