'use strict';
// What the browser does for these checks: it reads the delivered text of a page as a browser would, and says what stands on the open page.
// Each function is sent to it as text, together with `shared`, so none may use anything else.
/* global document, DOMParser, NodeFilter, Intl, location */

function shared() {
  const QUIET = ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'];
  const main = d => d.querySelector('main, [role=main]') ?? d.body;
  const words = (root, seen) => {
    const walk = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT), parts = [];
    for (let n; (n = walk.nextNode());) if (!QUIET.includes(n.parentElement?.tagName) && !n.parentElement?.closest('template, noscript') && (!seen || seen(n.parentElement))) parts.push(n.data);
    return [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(parts.join(' '))].filter(s => s.isWordLike).map(s => s.segment.toLowerCase());
  };
  const metas = (d, names) => [...d.querySelectorAll('meta[name]')].filter(m => names.includes(m.getAttribute('name').trim().toLowerCase())).map(m => m.getAttribute('content') ?? '');
  const ROBOTS = ['robots', 'googlebot', 'bingbot'];
  const links = (d, rel) => [...d.querySelectorAll('link[rel][href]')].filter(l => l.getAttribute('rel').toLowerCase().split(/\s+/).includes(rel));
  return { main, words, metas, links, ROBOTS };
}

// The facts of delivered pages. The page is not run, and nothing is fetched for it.
function facts({ words, metas, links, ROBOTS }, pages) {
  return pages.map(html => {
    // Without scripts an image in <noscript> would end the head, which no search engine that runs scripts sees.
    const d = new DOMParser().parseFromString(html.replace(/<noscript\b[\s\S]*?<\/noscript\s*>/gi, ''), 'text/html'), line = x => x.trim().replace(/\s+/g, ' ');
    return {
      language: (d.documentElement.getAttribute('lang') ?? '').trim(), base: d.querySelector('base[href]')?.getAttribute('href') ?? null,
      titles: [...d.head.querySelectorAll('title')].map(t => line(t.textContent)), descriptions: metas(d, ['description']).map(line), robots: metas(d, ROBOTS),
      canonicals: links(d, 'canonical').map(l => ({ to: l.getAttribute('href').trim(), head: d.head.contains(l) })),
      languages: links(d, 'alternate').filter(l => l.hasAttribute('hreflang')).map(l => ({ code: l.getAttribute('hreflang').trim(), to: l.getAttribute('href').trim(), head: d.head.contains(l) })),
      data: [...d.querySelectorAll('script[type]')].filter(s => s.type.split(';')[0].trim().toLowerCase() === 'application/ld+json').map(s => s.textContent), otherData: Boolean(d.querySelector('[itemscope][itemtype], [typeof]')),
      links: [...d.querySelectorAll('a[href], area[href]')].map(a => a.getAttribute('href').trim()), words: words(d.body),
    };
  });
}

// The addresses in a sitemap file, or in an index of such files. An error if it is no XML.
function sitemap(_, text) {
  const d = new DOMParser().parseFromString(text.trim(), 'text/xml'), wrong = d.querySelector('parsererror'), of = name => [...d.getElementsByTagNameNS('*', name)].flatMap(e => [...e.children].filter(c => c.localName === 'loc').map(c => c.textContent.trim()));
  return wrong ? { error: 'it is no valid XML' } : ['urlset', 'sitemapindex'].includes(d.documentElement.localName) ? { pages: of('url'), files: of('sitemap'), languages: [...d.getElementsByTagNameNS('*', 'url')].flatMap(u => [...u.children].filter(c => c.localName === 'link' && c.hasAttribute('hreflang')).map(c => ({ page: [...u.children].find(x => x.localName === 'loc')?.textContent.trim() ?? '', code: c.getAttribute('hreflang').trim(), to: (c.getAttribute('href') ?? '').trim(), head: true }))) } : { error: `it begins with <${d.documentElement.localName}>` };
}

// What a visitor sees once the scripts have run: waits until the text stays the same.
async function shown({ main, words, metas, links, ROBOTS }) {
  const size = () => document.body?.textContent.length ?? 0;
  for (let last = -1, same = 0, i = 0; i < 40 && same < 4; i++) { await new Promise(r => setTimeout(r, 125)); same = size() === last ? same + 1 : 0; last = size(); }
  return { at: location.href, words: document.body ? words(main(document), e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) : [], robots: metas(document, ROBOTS), canonicals: links(document, 'canonical').map(l => l.href) };
}

const sent = f => given => `(${f})((${shared})()${given === undefined ? '' : `, ${JSON.stringify(given)}`})`;
module.exports = { facts: sent(facts), sitemap: sent(sitemap), shown: sent(shown) };
