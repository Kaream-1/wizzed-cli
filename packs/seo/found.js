'use strict';
// R6-31: can the public pages be found and read? The walk begins at the named pages and goes on through the sitemap, the links and the language versions.
const { withPages } = require('../interface/browser.js');
const inPage = require('./in-page.js');
const structured = require('./structured.js');
const { siteAt, several, closing, read, robotsOf, sitemapOf } = require('./site.js');
const { isClosed, isSignIn } = require('./settings.js');

const MOST = 300, IN_ONE = 20, ENOUGH = .5;
const NO_PROMISE = 'These checks say whether the pages can be found and read. They promise no place in the results, and they do not measure loading speed.';

// The pages: Map of address → { at, named, listed, from, status, leads, facts, noindex }. `left`: how many were not looked at.
async function walk(site, settings, sitemap, browser) {
  const pages = new Map(), closed = isClosed(settings), waiting = new Map();
  // The sign-in page is to carry "noindex" (R6-32), so a link to it is no way to a public page.
  const add = (at, more) => { if (at === null || closed(at) || (!more.named && isSignIn(at, settings.closed?.signIn))) return; const known = pages.get(at) ?? waiting.get(at); if (known) { for (const [k, v] of Object.entries(more)) known[k] ??= v; } else waiting.set(at, { at, ...more }); };
  for (const p of settings.pages) add(p, { named: true });
  for (const p of sitemap.pages) add(site.at(p), { listed: true });
  while (waiting.size && pages.size < MOST) {
    // First what somebody named, then what has no "?": filters and sorting can have no end.
    const next = [...waiting.values()].sort((a, b) => rank(a) - rank(b)).slice(0, Math.min(MOST - pages.size, IN_ONE));
    for (const p of next) { waiting.delete(p.at); pages.set(p.at, p); }
    const answers = await several(next, p => site.ask(p.at));
    await read(browser, answers);
    answers.forEach((a, i) => {
      const p = Object.assign(next[i], a), f = p.facts;
      if (p.leads) return add(p.leads.to, { from: p.at });
      if (!f) return;
      for (const l of sitemap.languages) if (site.at(l.page) === p.at) f.languages.push(l);
      for (const l of [...f.languages, ...f.canonicals]) add(site.at(l.to, p.at, f.base), { from: p.at });
      for (const href of f.links) if (!/^(?!https?:)[a-z][a-z\d+.-]*:/i.test(href)) add(site.at(href, p.at, f.base), { from: p.at });
    });
  }
  return { pages, left: waiting.size };
}
const rank = p => p.named ? 0 : p.listed ? 1 : p.at.includes('?') ? 3 : 2;

// Opens the pages that count and notes what a visitor sees.
async function open(pages, site, browser) {
  for (let i = 0; i < pages.length; i += IN_ONE) {
    const some = pages.slice(i, i + IN_ONE), answers = await browser(some.flatMap(p => [['open', site.local + p.at], ['eval', inPage.shown()]]));
    some.forEach((p, n) => { p.shown = answers[n * 2 + 1]; });
  }
}

const primary = code => code.toLowerCase().split(/[-_]/)[0];
// What is wrong with a language code, or null.
function wrongCode(code) {
  if (code.toLowerCase() === 'x-default') return null;
  const m = /^([a-z]{2,3})(?:-[a-z]{4})?(?:-([a-z]{2}))?$/i.exec(code), known = (type, x) => new Intl.DisplayNames(['en'], { type, fallback: 'none' }).of(x) !== undefined;
  if (!m || !known('language', m[1].toLowerCase())) return 'is no code of a language, such as "ar" or "en-GB"';
  return m[2] && (!known('region', m[2].toUpperCase()) || new Intl.Locale(`en-${m[2]}`).region !== m[2].toUpperCase()) ? `names no country: "${m[2]}"` : null;
}

// Is this page meant to stand in the results? A page with "?" whose canonical address is another one is a form of that page.
const isForm = (p, own) => p.at.includes('?') && !p.named && !p.listed && own !== null && own !== p.at;
const canonicalOf = (site, p) => { const c = p.facts.canonicals.find(x => x.head); return c ? site.at(c.to, p.at, p.facts.base) : undefined; };

// The pages that are closed to search, or only a form of another, are not looked at any further.
const counting = (site, robots, pages) => [...pages.values()].filter(p => p.facts && !p.noindex && !robots.blocks(p.at) && !isForm(p, canonicalOf(site, p) ?? null));

// All faults and notes, from the facts alone: { faults: [[at, text]], notes }
function judge({ site, robots, sitemap, pages, left }) {
  const faults = [...sitemap.faults], notes = [], fault = (p, text) => faults.push([p.at, text]), note = (at, text) => notes.push([at, text]), all = [...pages.values()];
  const where = p => p.listed ? ', and it is in the sitemap' : p.from ? `, and ${p.from} leads there` : '';

  if (robots.status >= 500 || robots.status === 429) faults.push(['/robots.txt', `answers ${robots.status}, and search engines then stay away from the whole site`]);
  if (robots.html) note('/robots.txt', 'is an ordinary page and no robots file');
  for (const s of sitemap.foreign) note('/robots.txt', `names a sitemap at another address, which was not read: ${s}`);
  for (const s of new Set(sitemap.pages)) if (site.at(s) === null || !/^https?:\/\//i.test(s)) faults.push([sitemap.files[0], `names an address that is none of ${site.home}: ${s}`]);
  if (!sitemap.files.length && !sitemap.faults.length) note('/sitemap.xml', 'there is no sitemap. A small site whose pages all link to each other can do without one');
  else if (sitemap.files.length && !sitemap.named) note('/robots.txt', `does not name the sitemap ${sitemap.files[0]}`);

  for (const p of all) {
    const rule = robots.blocks(p.at);
    if (p.leads) { if (p.named || p.listed) fault(p, `is ${p.listed ? 'in the sitemap' : 'named as a page'}, but leads on to ${p.leads.said}`); continue; }
    if ([401, 403].includes(p.status) && !p.named && !p.listed) { note(p.at, `asks for a sign-in${where(p)}. It was not looked at`); continue; }
    if (p.status !== 200) { fault(p, `answers ${p.status}${where(p)}`); continue; }
    if (p.facts && rule) fault(p, `the robots file closes it to search ("${rule}")${where(p)}`);
    if (p.noindex) fault(p, `is closed to search by "${p.noindex}"`);
  }

  const good = counting(site, robots, pages), languages = new Set();
  const same = new Map();
  for (const p of good) {
    const f = p.facts, own = canonicalOf(site, p), to = f.canonicals.filter(c => c.head).map(c => c.to), lang = primary(f.language);
    if (lang) languages.add(lang);
    for (const [what, list] of [['title', f.titles], ['description', f.descriptions]]) {
      const full = list.filter(Boolean);
      if (!full.length) fault(p, `has no ${what}`); else if (new Set(full).size > 1) fault(p, `has ${full.length} different ${what}s`);
      if (full.length) { const key = JSON.stringify([what, lang, full[0].toLowerCase()]); same.set(key, [...same.get(key) ?? [], [p, what, full[0]]]); }
    }
    if (!to.length) fault(p, f.canonicals.length ? 'its canonical address stands outside of the head, where nobody reads it' : 'has no canonical address');
    else if (new Set(to.map(t => site.at(t, p.at, f.base) ?? t)).size > 1) fault(p, `has several canonical addresses: ${to.join(' ')}`);
    else if (own !== p.at) fault(p, `its canonical address is another page: ${to[0]}`);
    if (!f.data.length) { if (f.otherData) note(p.at, 'its structured data are not in the form of JSON-LD, so they were not looked at'); else fault(p, 'has no structured data'); }
    for (const text of structured.judge(f.data)) fault(p, text);
    if (sitemap.files.length && !p.listed && own === p.at && !p.at.includes('?')) fault(p, 'is not in the sitemap');
    if (p.shown) judgeShown(site, p, own, fault, note);
  }
  for (const list of same.values()) if (list.length > 1) for (const [p, what, text] of list) fault(p, `has the same ${what} as ${list.length - 1} other ${list.length === 2 ? 'page' : 'pages'}: "${text.slice(0, 80)}"`);

  judgeLanguages(site, robots, good, pages, languages, fault, note);
  if (left) note('/', `${left} more addresses were not looked at: these checks end after ${MOST}`);
  return { faults, notes, last: `${good.length} ${good.length === 1 ? 'page' : 'pages'} looked at. ${NO_PROMISE}` };
}

function judgeShown(site, p, own, fault, note) {
  const { shown, facts } = p, have = new Map();
  for (const w of facts.words) have.set(w, (have.get(w) ?? 0) + 1);
  const gone = shown.words.filter(w => { const n = have.get(w) ?? 0; have.set(w, n - 1); return n < 1; }), part = 1 - gone.length / (shown.words.length || 1);
  if (site.at(shown.at) !== p.at) return note(p.at, `a script leads on to ${shown.at}`);
  if (!shown.words.length) note(p.at, 'shows no text');
  if (part < ENOUGH) { fault(p, 'its main text is there only after a script has run'); note(p.at, `${gone.length} of ${shown.words.length} words are not in the delivered page, such as "${gone.slice(0, 6).join(' ')}"`); }
  else if (part < .9) note(p.at, `a part of its text comes by a script: ${gone.length} of ${shown.words.length} words`);
  if (closing(shown.robots)) fault(p, `a script closes it to search by "${closing(shown.robots)}"`);
  const after = shown.canonicals.map(c => site.at(c)).find(c => c !== own);
  if (own !== undefined && after !== undefined) fault(p, `a script changes its canonical address to ${after ?? shown.canonicals.join(' ')}`);
}

// Language versions: each names itself and the others, and the others point back.
function judgeLanguages(site, robots, good, pages, languages, fault, note) {
  const to = new Map(good.map(p => [p.at, p.facts.languages.filter(l => l.head).map(l => ({ ...l, at: site.at(l.to, p.at, p.facts.base) }))])), some = [...to.values()].some(l => l.length);
  if (languages.size > 1 && !some) return fault(good[0], `the pages are in ${[...languages].sort().join(' and ')}, and none of them names its other language versions (hreflang)`);
  for (const p of good) {
    const own = to.get(p.at);
    if (!own.length) { if (p.facts.languages.length) fault(p, 'its language versions stand outside of the head, where nobody reads them'); else if (some) note(p.at, 'names no other language version'); continue; }
    if (!own.some(l => l.at === p.at)) fault(p, 'its list of language versions leaves out the page itself');
    for (const l of own) {
      const wrong = wrongCode(l.code), other = l.at === null ? null : pages.get(l.at);
      if (wrong) fault(p, `the language version "${l.code}" ${wrong}`);
      if (!/^https?:\/\//i.test(l.to)) fault(p, `the language version "${l.code}" needs a whole address, not ${l.to}`);
      if (l.at === null) note(p.at, `its language version "${l.code}" is at another address, which was not looked at: ${l.to}`);
      if (!other) continue;
      if (!other.facts || other.noindex || robots.blocks(other.at)) { fault(p, `its language version "${l.code}" cannot be found: ${l.at}`); continue; }
      if (!wrong && l.code.toLowerCase() !== 'x-default' && other.facts.language && primary(other.facts.language) !== primary(l.code)) fault(p, `its language version "${l.code}" is a page in "${other.facts.language}": ${l.at}`);
      if (other.at !== p.at && to.has(other.at) && !to.get(other.at).some(x => x.at === p.at)) fault(other, `does not point back to its other language version ${p.at}`);
    }
  }
}

async function found(folder, settings) {
  if (!settings.pages) return { faults: [], notes: [], last: 'No public page is named, so there is nothing that has to be found.' };
  return withPages(folder, settings, async (browser, local) => {
    const site = siteAt(local, settings.address), robots = await robotsOf(site), sitemap = await sitemapOf(site, robots, browser), walked = await walk(site, settings, sitemap, browser);
    await open(counting(site, robots, walked.pages), site, browser);
    return judge({ site, robots, sitemap, ...walked });
  });
}

module.exports = { found, judge, wrongCode, NO_PROMISE };
