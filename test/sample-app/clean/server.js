'use strict';
// Shelf, the sample application of the packs that ship with Wizzed: a small library in two languages. usage: node server.js [<port>]
const fs = require('fs'), http = require('http'), path = require('path');

const TEXTS = Object.fromEntries(['en', 'ar'].map(l => [l, JSON.parse(fs.readFileSync(path.join(__dirname, 'texts', `${l}.json`), 'utf8'))]));
const BOOKS = [
  { id: 1, title: { en: 'The Long River', ar: 'النهر الطويل' }, pages: 312, colour: 'primary' },
  { id: 2, title: { en: 'Bread and Salt', ar: 'خبز وملح' }, pages: 184, colour: 'quiet' },
  { id: 3, title: { en: 'A House by the Sea', ar: 'بيت على البحر' }, pages: 240, colour: 'alert' },
];
const TYPES = { '.css': 'text/css', '.js': 'text/javascript' };
const safe = text => String(text).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
// A number or a name inside a sentence keeps its own direction.
const apart = text => `<bdi dir="ltr">${safe(text)}</bdi>`;

function words(language) {
  const find = key => key.split('.').reduce((at, k) => at?.[k], TEXTS[language]);
  return (key, values = {}) => safe(find(key) ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

function frame(language, title, body) {
  const t = words(language), other = language === 'en' ? 'ar' : 'en';
  return `<!doctype html>
<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><link rel="stylesheet" href="/site/style.css"><script src="/site/app.js" defer></script></head>
<body>
<a class="skip" href="#main">${t('skip')}</a>
<header class="top"><a class="brand" href="/${language}/"><span class="mark" aria-hidden="true"></span>${t('name')}</a>
<nav aria-label="${t('menu')}"><a href="/${language}/">${t('books')}</a> <a href="/${language}/#rules">${t('rules')}</a> <a href="/${other}/" lang="${other}">${t('language')}</a></nav></header>
<main id="main">
${body}
</main>
<footer id="rules"><p>${t('ask', { phone: apart('+20 100 555 0143') })}</p></footer>
</body></html>`;
}

const cover = (t, language, b) => `<svg class="cover ${b.colour}" role="img" aria-label="${t('cover', { title: safe(b.title[language]) })}" viewBox="0 0 60 80"><rect width="60" height="80"/></svg>`;

function list(language, query) {
  const t = words(language), found = BOOKS.filter(b => b.title[language].toLowerCase().includes(query.toLowerCase()));
  return frame(language, t('name'), `<h1>${t('welcome')}</h1>
<p class="note">${t('more', { percent: apart('+12%') })}</p>
<form class="search" role="search"><label for="q">${t('search')}</label><input id="q" name="q" value="${safe(query)}"><button>${t('find')}</button></form>
<p class="note" role="status">${found.length === 1 ? t('found.one') : t('found.many', { count: found.length })}</p>
<ul class="cards">${found.map(b => `<li class="card">${cover(t, language, b)}<div><h2><a href="/${language}/books/${b.id}">${safe(b.title[language])}</a></h2>
<p class="note">${t('pages', { count: b.pages })}</p>
<button class="save" aria-pressed="false" data-saved="${t('saved')}">${t('save')}</button></div></li>`).join('')}</ul>`);
}

function one(language, b) {
  const t = words(language), title = safe(b.title[language]);
  return frame(language, title, `<p><a class="back" href="/${language}/"><span class="arrow" aria-hidden="true"></span>${t('back')}</a></p>
<h1>${title}</h1>
<div class="card">${cover(t, language, b)}<div><p>${t('pages', { count: b.pages })}</p>
<button class="borrow" data-done="${t('borrowed')}">${t('borrow')}</button><p class="answer" role="status"></p>
<p class="warning">${t('overdue')}</p></div></div>`);
}

function answer(address) {
  const [, language, kind, id] = address.pathname.split('/');
  if (language === 'site') {
    const file = path.join(__dirname, 'site', path.basename(address.pathname));
    return fs.existsSync(file) ? { type: TYPES[path.extname(file)], body: fs.readFileSync(file) } : null;
  }
  if (!Object.hasOwn(TEXTS, language)) return null;
  if (!kind) return { body: list(language, address.searchParams.get('q') ?? '') };
  const book = kind === 'books' && BOOKS.find(b => String(b.id) === id);
  return book ? { body: one(language, book) } : null;
}

// The same books for other programs, as openapi.json describes it.
const forOthers = b => ({ id: b.id, title: b.title.en, pages: b.pages });
const whole = (n, most) => Number.isInteger(n) && n >= 1 && n <= most;
const DUE = '2030-01-31';

async function api(request, address) {
  const [, , kind, id, more] = address.pathname.split('/'), get = request.method === 'GET';
  if (get && kind === 'books' && id === undefined) return [200, BOOKS.map(forOthers)];
  if (get && kind === 'books' && more === undefined) { const book = BOOKS.find(b => String(b.id) === id); return book ? [200, forOthers(book)] : [404, { problem: 'There is no such book' }]; }
  if (request.method !== 'POST' || kind !== 'loans' || id !== undefined) return [404, { problem: 'There is nothing here' }];
  let wish;
  try { const parts = []; for await (const p of request) parts.push(p); wish = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return [400, { problem: 'This is no JSON' }]; }
  if (!whole(wish?.book, BOOKS.length) || !whole(wish.member, 100000) || (wish.until !== undefined && typeof wish.until !== 'string')) return [400, { problem: 'A loan needs a book and a member' }];
  return [201, { book: wish.book, member: wish.member, due: wish.until ?? DUE }];
}

http.createServer((request, response) => {
  const address = new URL(request.url, 'http://localhost');
  if (address.pathname.startsWith('/api/')) return api(request, address).then(([status, body]) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body)));
  if (address.pathname === '/') return response.writeHead(302, { location: '/en/' }).end();
  const found = answer(address);
  response.writeHead(found ? 200 : 404, { 'content-type': `${found?.type ?? 'text/html'}; charset=utf-8` }).end(found?.body ?? 'Not found');
}).listen(Number(process.argv[2] ?? 8080), '127.0.0.1');
