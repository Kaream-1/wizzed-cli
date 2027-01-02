'use strict';
// Shelf, the sample application of the packs that ship with Wizzed: a small library in two languages. usage: node server.js [<port>] [copy]
// With "copy" it is the copy for tests: nobody sees anything of it without the password.
const crypto = require('crypto'), fs = require('fs'), http = require('http'), path = require('path');

const TEXTS = Object.fromEntries(['en', 'ar'].map(l => [l, JSON.parse(fs.readFileSync(path.join(__dirname, 'texts', `${l}.json`), 'utf8'))]));
const BOOKS = [
  { id: 1, title: { en: 'The Long River', ar: 'النهر الطويل' }, pages: 312, colour: 'primary' },
  { id: 2, title: { en: 'Bread and Salt', ar: 'خبز وملح' }, pages: 184, colour: 'quiet' },
  { id: 3, title: { en: 'A House by the Sea', ar: 'بيت على البحر' }, pages: 240, colour: 'alert' },
];
// The address at which everybody finds it, and the pages that are meant to be found.
const HOME = 'https://shelf.example', COPY = process.argv[3] === 'copy', LANGUAGES = Object.keys(TEXTS);
const PLACES = ['', ...BOOKS.map(b => `books/${b.id}`)];
const TYPES = { '.css': 'text/css', '.js': 'text/javascript' };
const safe = text => String(text).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
// A number or a name inside a sentence keeps its own direction.
const apart = text => `<bdi dir="ltr">${safe(text)}</bdi>`;

function words(language) {
  const find = key => key.split('.').reduce((at, k) => at?.[k], TEXTS[language]);
  return (key, values = {}) => safe(find(key) ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

// What a search engine reads in the head of a page: what it is about, its one address, and the same page in the other language.
function found(language, { at, about, data }) {
  const own = `${HOME}/${language}/${at}`;
  return `<meta name="description" content="${about}"><link rel="canonical" href="${own}">
${LANGUAGES.map(l => `<link rel="alternate" hreflang="${l}" href="${HOME}/${l}/${at}">`).join('')}
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...data, url: own, inLanguage: language }).replaceAll('<', '\\u003c')}</script>`;
}

function frame(language, title, body, page) {
  const t = words(language), other = language === 'en' ? 'ar' : 'en';
  return `<!doctype html>
<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${found(language, page)}
<link rel="stylesheet" href="/site/style.css"><script src="/site/app.js" defer></script></head>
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
<button class="save" aria-pressed="false" data-saved="${t('saved')}">${t('save')}</button></div></li>`).join('')}</ul>`, { at: '', about: t('about'), data: { '@type': 'WebSite', name: TEXTS[language].name } });
}

function one(language, b) {
  const t = words(language), title = safe(b.title[language]);
  return frame(language, title, `<p><a class="back" href="/${language}/"><span class="arrow" aria-hidden="true"></span>${t('back')}</a></p>
<h1>${title}</h1>
<div class="card">${cover(t, language, b)}<div><p>${t('pages', { count: b.pages })}</p>
<button class="borrow" data-done="${t('borrowed')}">${t('borrow')}</button><p class="answer" role="status"></p>
<p class="warning">${t('overdue')}</p></div></div>`, { at: `books/${b.id}`, about: t('aboutBook', { title, count: b.pages }), data: { '@type': 'Book', name: b.title[language], numberOfPages: b.pages } });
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

// What search engines ask for first.
const FILES = {
  '/robots.txt': () => ({ type: 'text/plain', body: `User-agent: *\nDisallow: /api/\nSitemap: ${HOME}/sitemap.xml\n` }),
  '/sitemap.xml': () => ({ type: 'application/xml', body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${LANGUAGES.flatMap(l => PLACES.map(p => `<url><loc>${HOME}/${l}/${p}</loc></url>`)).join('')}</urlset>` }),
};

// The desk and the copy for tests are open only with the password. Without one in the surroundings they are open to nobody.
const closed = address => COPY || address.pathname === '/desk' || address.pathname.startsWith('/desk/');
function known(request) {
  const hash = text => crypto.createHash('sha256').update(text).digest(), own = process.env.SHELF_PASSWORD;
  return Boolean(own) && crypto.timingSafeEqual(hash(request.headers.authorization ?? ''), hash(`Basic ${Buffer.from(`desk:${own}`).toString('base64')}`));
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

// The readers of the test copy. They exist only if it was started with a password for them. Each has one loan; the desk sees all.
const READERS = process.env.WZ_TEST_PASSWORD ? { 'reader-one': 'reader', 'reader-two': 'reader', 'desk-one': 'desk' } : {};
const LOANS = [{ id: 1, reader: 'reader-one', book: 1 }, { id: 2, reader: 'reader-two', book: 2 }];
const sessions = new Map(), wrong = new Map(), MOST_WRONG = 5;
const html = { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex' }, keep = id => `session=${id}; Path=/; HttpOnly; Secure; SameSite=Lax`;
const sessionOf = request => /(?:^|;\s*)session=([^;]+)/.exec(request.headers.cookie ?? '')?.[1];
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());

async function signIn(request, response) {
  const parts = []; for await (const p of request) parts.push(p);
  const sent = new URLSearchParams(Buffer.concat(parts).toString('utf8')), name = sent.get('name') ?? '', bad = wrong.get(name) ?? 0;
  if (bad >= MOST_WRONG) return response.writeHead(429, html).end('Too many attempts');
  if (!Object.hasOwn(READERS, name) || !same(sent.get('password') ?? '', process.env.WZ_TEST_PASSWORD)) { wrong.set(name, bad + 1); return response.writeHead(401, html).end('The name or the password is wrong'); }
  const id = crypto.randomUUID();
  sessions.set(id, name); wrong.delete(name);
  return response.writeHead(303, { ...html, location: '/en/', 'set-cookie': keep(id) }).end();
}

// The loans of a reader: GET /my/loans/<id>, and POST /my/loans/<id>/return
function mine(request, response, address, name) {
  const [, , , id, what] = address.pathname.split('/'), loan = LOANS.find(l => String(l.id) === id);
  if (!name) return response.writeHead(401, html).end('Please sign in');
  if (!loan || loan.reader !== name) return response.writeHead(404, html).end('Not found');
  if (what === undefined && request.method === 'GET') return response.writeHead(200, html).end(`<!doctype html><html lang="en"><title>Loan</title><h1>${safe(BOOKS[loan.book - 1].title.en)}</h1></html>`);
  if (what === 'return' && request.method === 'POST') { loan.returned = true; return response.writeHead(200, html).end('Thank you'); }
  return response.writeHead(404, html).end('Not found');
}

// What protects the visitor in the browser, on every answer.
const PROTECTED = { 'content-security-policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'", 'x-content-type-options': 'nosniff' };

http.createServer((request, response) => {
  const address = new URL(request.url, 'http://localhost'), session = sessionOf(request), name = sessions.get(session);
  for (const [header, value] of Object.entries(PROTECTED)) response.setHeader(header, value);
  if (address.pathname === '/sign-in' && request.method === 'POST') return signIn(request, response);
  if (address.pathname === '/sign-in') return response.writeHead(200, { ...html, 'set-cookie': keep(crypto.randomUUID()) }).end('<!doctype html><html lang="en"><title>Sign in</title><form method="post"><label>Name <input name="name"></label><label>Password <input name="password" type="password"></label><button>Sign in</button></form></html>');
  if (address.pathname === '/sign-out' && request.method === 'POST') { sessions.delete(session); return response.writeHead(303, { location: '/en/', 'set-cookie': 'session=; Path=/; Max-Age=0' }).end(); }
  if (address.pathname.startsWith('/my/loans/')) return mine(request, response, address, name);
  if (address.pathname.startsWith('/desk') && name) return response.writeHead(READERS[name] === 'desk' ? 200 : 403, html).end('<!doctype html><html lang="en"><title>Desk</title></html>');
  if (closed(address) && !known(request)) return response.writeHead(401, { 'www-authenticate': 'Basic realm="Shelf"', 'x-robots-tag': 'noindex' }).end('Only with a password');
  if (address.pathname.startsWith('/desk')) return response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex' }).end('<!doctype html><html lang="en"><title>Desk</title><h1>Who has borrowed what</h1></html>');
  if (address.pathname.startsWith('/api/')) return api(request, address).then(([status, body]) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body)));
  if (address.pathname === '/') return response.writeHead(302, { location: '/en/' }).end();
  const found = Object.hasOwn(FILES, address.pathname) ? FILES[address.pathname]() : answer(address);
  response.writeHead(found ? 200 : 404, { 'content-type': `${found?.type ?? 'text/html'}; charset=utf-8` }).end(found?.body ?? 'Not found');
}).listen(Number(process.argv[2] ?? 8080), '127.0.0.1');
