'use strict';
// The started site as a search engine meets it: asks without a cookie or a sign-in, follows no redirect unseen, and reads robots file and sitemap.
const zlib = require('zlib');
const inPage = require('./in-page.js');
const robotsFile = require('./robots.js');
const { spelled } = require('./settings.js');

const WAIT = 30_000, MOST_FILES = 50, AT_ONCE = 4;

async function several(list, work) {
  const out = [], left = list.map((x, i) => [x, i]);
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let next; (next = left.shift());) out[next[1]] = await work(next[0]); }));
  return out;
}

// { local, home, ask, at, url }. `home` is the public address: an address of the page that leads there, or to this computer's own, is one of the site.
function siteAt(local, home = local) {
  // The place on the site, such as "/en/?page=2", or null for an address elsewhere.
  const at = (href, from = '/', base = null) => { try { const here = new URL(from, home), u = new URL(href, base ? new URL(base, here) : here); return [home, local].includes(u.origin) ? spelled(u.pathname + u.search) : null; } catch { return null; } };
  async function ask(place) {
    const r = await fetch(local + place, { redirect: 'manual', signal: AbortSignal.timeout(WAIT), headers: { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' } });
    const body = Buffer.from(await r.arrayBuffer()), plain = body[0] === 0x1f && body[1] === 0x8b ? zlib.gunzipSync(body) : body, type = (r.headers.get('content-type') ?? '').toLowerCase();
    let text; try { text = new TextDecoder(/charset="?([^\s;"]+)/.exec(type)?.[1] ?? 'utf-8').decode(plain); } catch { text = plain.toString('utf8'); }
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    return { at: place, status: r.status, html: /\bx?html\b/.test(type), text, leads: to && { said: to, to: at(to, place) }, robots: r.headers.get('x-robots-tag') ?? '', link: r.headers.get('link') ?? '' };
  }
  return { local, home, at, ask };
}

// The words of a robots instruction that close a page to search: "noindex" and "none", also after the name of a crawler.
const ABOUT_ALL = /^(?:(?:robots|googlebot|bingbot|\*)\s*:\s*)?(noindex|none)$/i;
const closing = texts => texts.flatMap(t => t.split(',')).map(w => ABOUT_ALL.exec(w.trim())?.[1].toLowerCase()).find(Boolean) ?? null;

// Link headers: [{ to, rel, code }]
const linksIn = header => [...header.matchAll(/<([^>]*)>((?:\s*;\s*[\w*-]+\s*=\s*(?:"[^"]*"|[^\s;,"]+))*)/g)].map(([, to, more]) => { const of = name => new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^\\s;,"]+))`, 'i').exec(more)?.slice(1).find(x => x !== undefined) ?? null; return { to, rel: (of('rel') ?? '').toLowerCase().split(/\s+/), code: of('hreflang') }; });

// The facts of delivered pages, those of the answer and its headers with them.
async function read(browser, answers) {
  const pages = answers.filter(a => a.status === 200 && a.html);
  if (!pages.length) return;
  const [, facts] = await browser([['open', 'about:blank'], ['eval', inPage.facts(pages.map(p => p.text))]]);
  pages.forEach((p, i) => {
    const f = p.facts = facts[i], links = linksIn(p.link);
    f.canonicals.push(...links.filter(l => l.rel.includes('canonical')).map(l => ({ to: l.to, head: true })));
    f.languages.push(...links.filter(l => l.rel.includes('alternate') && l.code).map(l => ({ code: l.code, to: l.to, head: true })));
    p.noindex = closing(f.robots) ?? closing([p.robots]);
  });
}

// { status, blocks(at), sitemaps, html }
async function robotsOf(site) {
  const r = await site.ask('/robots.txt'), rules = robotsFile.parse(r.status === 200 && !r.html ? r.text : '');
  return { status: r.status, html: r.status === 200 && r.html, groups: rules.groups, sitemaps: rules.sitemaps, blocks: at => robotsFile.blocks(rules, at) };
}

// Every sitemap that the robots file names, or /sitemap.xml: { named, files: [at], pages: [address], languages, faults: [[file, text]], foreign }
async function sitemapOf(site, robots, browser) {
  const named = robots.sitemaps.length > 0, found = { named, files: [], pages: [], languages: [], faults: [], foreign: [] }, seen = new Set(), queue = named ? [...robots.sitemaps] : ['/sitemap.xml'];
  while (queue.length && seen.size < MOST_FILES) {
    const said = queue.shift(), at = site.at(said);
    if (seen.has(said)) continue;
    seen.add(said);
    if (named && !/^https?:\/\//i.test(said)) found.faults.push(['/robots.txt', `names the sitemap ${JSON.stringify(said)}, and it has to be a whole address with "https://"`]);
    if (at === null) { found.foreign.push(said); continue; }
    const r = await site.ask(at);
    if (r.status !== 200 || r.html) { if (named || seen.size > 1) found.faults.push([at, `is named as a sitemap and ${r.html && r.status === 200 ? 'is an ordinary page' : `answers ${r.status}`}`]); continue; }
    const [, map] = await browser([['open', 'about:blank'], ['eval', inPage.sitemap(r.text)]]);
    if (map.error) { found.faults.push([at, `the sitemap cannot be read: ${map.error}`]); continue; }
    found.files.push(at); found.pages.push(...map.pages); found.languages.push(...map.languages); queue.push(...map.files);
  }
  if (queue.length) found.faults.push([site.at(queue[0]) ?? queue[0], `only the first ${MOST_FILES} sitemaps were read`]);
  return found;
}

module.exports = { siteAt, several, closing, linksIn, read, robotsOf, sitemapOf };
