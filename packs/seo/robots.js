'use strict';
// The robots file, as RFC 9309 reads it: the group that names the crawler counts, otherwise "*"; the longest rule wins, and "Allow" wins a draw.

const CRAWLERS = ['googlebot', 'bingbot']; // Those of the two large indexes. Who else may come is a decision of the owner (R6-66).

// { groups: [{ agents, rules: [{ allow, path }] }], sitemaps }
function parse(text) {
  const groups = [], sitemaps = [];
  let group = null, naming = false;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const m = /^\s*([A-Za-z-]+)\s*:\s*(.*)$/.exec(line.replace(/#.*$/, ''));
    if (!m) continue;
    const name = m[1].toLowerCase(), value = m[2].trim();
    if (name === 'sitemap') { if (value) sitemaps.push(value); continue; }
    if (name === 'user-agent') { if (!naming) groups.push(group = { agents: [], rules: [] }); group.agents.push(value.toLowerCase().split('/')[0].trim()); naming = true; continue; }
    if (name !== 'allow' && name !== 'disallow') continue;
    naming = false;
    if (group && value) group.rules.push({ allow: name === 'allow', path: value });
  }
  return { groups, sitemaps };
}

// One spelling for letters that can stand as they are or as %xx.
const spelled = path => { try { return encodeURI(decodeURI(path)); } catch { return path; } };
function fits(rule, at) {
  const open = !rule.endsWith('$'), parts = spelled(open ? rule : rule.slice(0, -1)).split('*').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${parts.join('.*')}${open ? '' : '$'}`).test(spelled(at));
}

// The rule that closes this address to one of the crawlers, or null.
function blocks({ groups }, at) {
  for (const crawler of CRAWLERS) {
    const own = groups.filter(g => g.agents.includes(crawler)), rules = (own.length ? own : groups.filter(g => g.agents.includes('*'))).flatMap(g => g.rules);
    const best = rules.filter(r => fits(r.path, at)).sort((a, b) => b.path.length - a.path.length || b.allow - a.allow)[0];
    if (best && !best.allow) return `Disallow: ${best.path}`;
  }
  return null;
}

module.exports = { parse, blocks };
