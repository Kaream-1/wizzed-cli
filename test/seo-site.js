'use strict';
// A small site for the tests of the SEO pack: `looked(t, check, { pages, settings, copy, traits, files })` starts it from `pages`, address → { status, headers, body },
// and runs one check of the pack on it with the real browser. { code, text }. `page` writes one sound page.
const { after } = require('node:test');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { run } = require('./changed-project.js');
const { real } = require('./real-engines.js');

const HOME = 'https://site.example';
const SERVER = `const pages = require('./' + process.argv[3]);
require('http').createServer((q, a) => { const p = pages[q.url] ?? pages['*'] ?? { status: 404, body: 'gone' }; a.writeHead(p.status ?? 200, { 'content-type': 'text/html; charset=utf-8', ...p.headers }).end(p.gzip ? require('zlib').gzipSync(p.body) : p.body ?? ''); }).listen(+process.argv[2], '127.0.0.1');`;

const page = (at, { title = `Title of ${at}`, about = `What stands on ${at}`, language = 'en', canonical = HOME + at, head = '', body = `<main><h1>${title}</h1><p>Enough words to be read by somebody who came for ${at}</p></main>`, links = [], data = { '@context': 'https://schema.org', '@type': 'WebPage', name: title } } = {}) => ({
  body: `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="${about}"><link rel="canonical" href="${canonical}">${head}<script type="application/ld+json">${JSON.stringify(data)}</script></head><body>${links.map(l => `<a href="${l}">${l}</a>`).join(' ')}${body}</body></html>`,
});
const sitemap = (...list) => ({ headers: { 'content-type': 'application/xml' }, body: `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${list.map(l => `<url><loc>${l.startsWith('/') ? HOME + l : l}</loc></url>`).join('')}</urlset>` });
const robots = (...lines) => ({ headers: { 'content-type': 'text/plain' }, body: lines.join('\n') });
const site = name => ({ run: ['node', 'server.js', '{port}', name] });

// The browser is unpacked once for a whole file of tests: that takes longer than most of them. It begins here, because a hook that is
// set inside of a test belongs to that test and would take the browser away after it.
const given = real.skip ? null : real.given({ after }, ['browser']);

async function looked(t, check, { pages = {}, settings = {}, copy, traits = [], files = {} }) {
  const project = tempFolder(t), cwd = path.join(project, 'site');
  fs.mkdirSync(cwd);
  const all = { 'server.js': SERVER, 'pages.json': JSON.stringify(pages), ...copy && { 'copy.json': JSON.stringify(copy) }, 'seo.json': JSON.stringify({ schemaVersion: 1, site: site('pages.json'), address: HOME, ...copy && { copy: { site: site('copy.json') } }, ...settings }), ...files };
  for (const [name, text] of Object.entries(all)) fs.writeFileSync(path.join(cwd, name), text);
  fs.writeFileSync(path.join(project, 'wizzed.json'), JSON.stringify({ components: [{ id: 'site', path: 'site', traits }] }));
  return run('seo', [check], { cwd, env: await given });
}

module.exports = { HOME, page, sitemap, robots, site, looked };
