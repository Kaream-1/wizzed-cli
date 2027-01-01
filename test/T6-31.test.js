'use strict';
// R6-31: the started website as a search engine meets it. The ten planted faults are in seo-pack.test.js; here are the rules, and sites that are unusual.
const test = require('node:test'), assert = require('assert');
const { lacking } = require('./interface-project.js');
const { HOME, page, sitemap, robots, looked } = require('./seo-site.js');
const { parse, blocks } = require('../packs/seo/robots.js');
const { closing, linksIn } = require('../packs/seo/site.js');
const { judge: data } = require('../packs/seo/structured.js');
const { wrongCode, NO_PROMISE } = require('../packs/seo/found.js');
const { grouped } = require('../packs/seo/check.js');

test('T6-31 the robots file is read as its standard says', () => {
  const says = (text, at) => blocks(parse(text), at);
  for (const [text, at, closes] of [
    ['User-agent: *\nDisallow: /', '/a', true], ['User-agent: *\nDisallow:', '/a', false], ['', '/a', false], ['Disallow: /', '/a', false],
    ['User-agent: *\nDisallow: /a\nAllow: /a/b', '/a/b/c', false], ['User-agent: *\nAllow: /a\nDisallow: /a', '/a', false], ['User-agent: *\nDisallow: /*.pdf$', '/x/y.pdf', true], ['User-agent: *\nDisallow: /*.pdf$', '/x/y.pdf?a', false],
    ['user-agent: GoogleBot\ndisallow: /a\n\nUser-agent: *\nDisallow: /b', '/a', true], ['User-agent: Googlebot-Image\nDisallow: /', '/a', false], ['User-agent: GPTBot\nDisallow: /', '/a', false],
    ['User-agent: a\nUser-agent: bingbot # two names\nDisallow: /a', '/a', true], ['User-agent: *\nDisallow: /x\nSitemap: https://a.example/s.xml\nDisallow: /a', '/a', true], ['User-agent: *\nDisallow: /كتب', '/%D9%83%D8%AA%D8%A8/1', true], ['\uFEFFUser-agent: *\r\nDisallow: /a.b', '/axb', false],
  ]) assert.equal(says(text, at) !== null, closes, `${JSON.stringify(text)} and ${at}`);
  assert.deepEqual(parse('Sitemap: https://a.example/s.xml?x=1').sitemaps, ['https://a.example/s.xml?x=1']);
});

test('T6-31 what closes a page to search, and what only looks like it', () => {
  for (const text of ['noindex', 'NOINDEX, nofollow', 'none', 'googlebot: noindex', 'nofollow,noindex']) assert.ok(closing([text]), text);
  for (const text of ['', 'index, follow', 'max-image-preview:none', 'nofollow', 'otherbot: noindex', 'noindexing']) assert.equal(closing([text]), null, text);
  assert.deepEqual(linksIn('<https://a.example/x,y>; rel="canonical", </ar>; rel=alternate; hreflang="ar"').map(l => [l.to, l.rel[0], l.code]), [['https://a.example/x,y', 'canonical', null], ['/ar', 'alternate', 'ar']]);
});

test('T6-31 codes of languages and countries', () => {
  for (const code of ['en', 'ar', 'en-GB', 'zh-Hant', 'zh-Hant-TW', 'x-default', 'ar-eg']) assert.equal(wrongCode(code), null, code);
  for (const code of ['en-UK', 'en_GB', 'english', 'xx', 'en-XX', '']) assert.ok(wrongCode(code), code);
});

test('T6-31 structured data: what cannot be read, and what Google needs for a type', () => {
  const one = more => data([JSON.stringify({ '@context': 'https://schema.org', ...more })]).join('\n');
  for (const good of [{ '@type': 'Organization', name: 'x' }, { '@graph': [{ '@type': ['Product', 'Book'], name: 'x', offers: { '@type': 'Offer', price: 3 } }] }, { '@type': 'Event', name: 'x', startDate: '2027-02-03T19:00+02:00', location: 'here' }, { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, item: { '@id': '/', name: 'Home' } }] }]) assert.equal(one(good), '', JSON.stringify(good));
  for (const [bad, says] of [[{ name: 'x' }, /no "@type"/], [{ '@type': 'Product', name: 'x' }, /Product lacks "offers" or "review" or "aggregateRating"/], [{ '@type': 'Event', name: 'x', location: 'y', startDate: 'Friday' }, /no date.*Friday/], [{ '@type': 'Organization', name: ' ' }, /"name" is empty/],
    [{ '@type': 'BreadcrumbList', itemListElement: [{ position: 1 }] }, /step 1 lacks/], [{ '@context': 'https://example.com', '@type': 'Thing' }, /"@context"/], [{ '@graph': ['x'] }, /no object/]]) assert.match(one(bad), says);
  assert.match(data(['{"a":1,}']).join(), /cannot be read/); assert.match(data(['']).join(), /cannot be read/); assert.match(data(['null']).join(), /no object/);
});

test('T6-31 the same fault on many pages is one line', () => {
  assert.deepEqual(grouped(['/a: x', '/b: x', '/a: y: z', '/a: x', 'without an address']), ['/a /b: x', '/a: y: z', 'without an address']);
  assert.deepEqual(grouped(Array.from({ length: 9 }, (_, i) => `/${i}: x`)), ['/0 /1 /2 /3 /4 and 4 more: x']);
  assert.match(NO_PROMISE, /no place in the results/);
});

const plain = { 'content-type': 'text/plain' };

test('T6-31 an unusual and sound site stays quiet', { skip: lacking() }, async t => {
  const both = ['en', 'ar'].map(l => `<link rel="alternate" hreflang="${l}" href="${HOME}/${l}">`).join(''), noscript = '<noscript><img src="/pixel"></noscript>';
  const r = await looked(t, 'found', {
    pages: {
      '/robots.txt': robots('User-agent: *', 'Disallow: /cart', 'User-agent: GPTBot', 'Disallow: /', `Sitemap: ${HOME}/all.xml`),
      '/all.xml': { headers: { 'content-type': 'application/xml' }, body: `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${HOME}/part.xml.gz</loc></sitemap></sitemapindex>` },
      '/part.xml.gz': { ...sitemap('/en', '/ar', '/list', '/late'), headers: { 'content-type': 'application/gzip' }, gzip: true },
      // An image in <noscript> ends the head of a page that is read without scripts. What comes after it still counts.
      '/en': page('/en', { head: noscript + both, links: ['/list', '/desk/', 'mailto:a@example.invalid', 'https://elsewhere.example/', '#part', '/paper.pdf', '/old'] }),
      '/ar': page('/ar', { language: 'ar', title: 'عنوان', about: 'وصف', head: both }),
      '/list': page('/list', { links: ['/list?sort=price', '?page=2', 'javascript:void(0)'] }),
      '/list?sort=price': page('/list?sort=price', { canonical: `${HOME}/list`, title: 'Title of /list' }),
      '/list?page=2': page('/list?page=2', {}),
      // A small part that a script adds is no fault.
      '/late': page('/late', { body: '<main><p>One two three four five six seven eight nine ten eleven twelve</p></main><script>setTimeout(() => document.querySelector("main").append(" later"), 200)</script>' }),
      '/old': { status: 301, headers: { location: '/list' } }, '/paper.pdf': { headers: { 'content-type': 'application/pdf' }, body: '%PDF' },
    }, settings: { pages: ['/en'], closed: { pages: ['/desk/'] } },
  });
  assert.equal(r.code, 0, r.text); assert.match(r.text, /5 pages looked at/); assert.ok(r.text.includes(NO_PROMISE)); assert.doesNotMatch(r.text, /\/desk/);
  assert.doesNotMatch(r.text.replace(NO_PROMISE, ''), /\brank|first place|score/i);
});

test('T6-31 a link to the sign-in page, and addresses in Arabic letters, are no fault', { skip: lacking() }, async t => {
  const at = encodeURI('/كتب'), links = ['/sign-in', '/sign-in?next=/', '/كتب', at.toLowerCase()];
  const signIn = page('/sign-in', { head: '<meta name="robots" content="noindex">' }), r = await looked(t, 'found', {
    pages: { '/': page('/', { links }), [at]: page(at.toLowerCase()), '/sign-in': signIn, '/sign-in?next=/': signIn, '/sitemap.xml': sitemap('/', '/كتب') },
    settings: { pages: ['/', '/كتب'], closed: { pages: ['/desk/'], signIn: '/sign-in' } },
  });
  assert.equal(r.code, 0, r.text); assert.match(r.text, /^2 pages looked at/m);
});

test('T6-31 faults beside the ten planted ones', { skip: lacking() }, async t => {
  const alternate = (code, to) => `<link rel="alternate" hreflang="${code}" href="${to}">`, r = await looked(t, 'found', {
    pages: {
      '/robots.txt': robots('Sitemap: /s.xml'), '/s.xml': sitemap('/', '/moved', 'http://localhost:3000/', '/header', '/refuses'),
      '/': page('/', { links: ['/script-closes', '/twice', '/codes', '/body', '/empty', '/cart', '/only-linked', '/broken'] }),
      '/moved': { status: 302, headers: { location: '/' } }, '/header': { ...page('/header'), headers: { 'x-robots-tag': 'noindex' } }, '/refuses': { status: 403, body: 'no' },
      '/script-closes': page('/script-closes', { body: '<main><p>Enough words to be read here</p></main><script>const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex"; document.head.append(m);</script>' }),
      '/twice': page('/twice', { head: `<title>Second</title><link rel="canonical" href="${HOME}/">` }),
      '/codes': page('/codes', { head: alternate('en-UK', `${HOME}/codes`) + alternate('fr', `${HOME}/body`) + alternate('de', `${HOME}/nowhere`) }),
      '/body': { body: page('/body').body.replace(/<link rel="canonical"[^>]*>/, '').replace('<main>', `<main><link rel="canonical" href="${HOME}/body">`) },
      '/empty': { body: '<!doctype html><html lang="en"><head><title> </title></head><body><main>Some words that are here</main></body></html>' },
      '/cart': page('/cart', { head: '<meta name="robots" content="noindex">' }), '/only-linked': page('/only-linked', { canonical: 'http://localhost:3000/only-linked' }), '/broken': { status: 500 },
    }, settings: { pages: ['/'], exceptions: [{ check: 'found', finding: '/cart: is closed to search', reason: 'Nobody searches for a cart' }] },
  });
  assert.equal(r.code, 1, r.text);
  for (const says of [/\/robots\.txt: names the sitemap "\/s\.xml"/, /names an address that is none of https:\/\/site\.example: http:\/\/localhost:3000/, /\/moved: is in the sitemap, but leads on to \//, /\/header: is closed to search by "noindex"/, /\/refuses: answers 403/, /\/script-closes: a script closes it/,
    /\/twice: has 2 different titles/, /\/twice: has several canonical/, /\/codes: the language version "en-UK" names no country/, /\/codes: its language version "fr" is a page in "en"/, /\/codes: its language version "de" cannot be found/, /\/nowhere: answers 404/, /\/body: its canonical address stands outside/,
    /\/empty: has no title/, /\/empty: has no description/, /\/empty: has no canonical/, /\/empty: has no structured data/, /\/only-linked: its canonical address is another page: http:\/\/localhost:3000/, /\/broken: answers 500, and \/ leads there/, /note: allowed \(Nobody searches for a cart\): \/cart/]) assert.match(r.text, says);
});

test('T6-31 filters without an end stop the walk, and it says so', { skip: lacking() }, async t => {
  const r = await looked(t, 'found', { pages: { '/': page('/', { links: Array.from({ length: 320 }, (_, i) => `/?f=${i}`) }), '*': page('/') }, settings: { pages: ['/'] } });
  assert.match(r.text, /2\d more addresses were not looked at: these checks end after 300/); assert.match(r.text, /\/robots\.txt: is an ordinary page/); assert.match(r.text, /^1 page looked at/m, r.text);
});

test('T6-31 pages in two languages that do not know each other', { skip: lacking() }, async t => {
  const r = await looked(t, 'found', { pages: { '/': page('/', { links: ['/ar'] }), '/ar': page('/ar', { language: 'ar' }) }, settings: { pages: ['/'] } });
  assert.deepEqual([r.code, /the pages are in ar and en, and none of them names/.test(r.text)], [1, true], r.text);
});
