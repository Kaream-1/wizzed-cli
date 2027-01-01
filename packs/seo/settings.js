'use strict';
// seo.json, in the folder of the component: where the site is found, which pages are public, and what must not be found. Written by the project, read only here.
const common = require('../common/settings.js');
const { isText, isObject, isList, inside, isPages, PAGES, isException } = common;

const FILE = 'seo.json', CHECKS = ['found', 'hidden'];
const ABOUT = 'where the site is found, which pages are public and which must not be found';

const isAddress = x => { try { return /^https?:$/.test(new URL(x).protocol) && new URL(x).origin === x; } catch { return false; } };
const isPlace = x => isText(x) && /^\/(?![/\\])[^#]*$/.test(x);
const only = (x, names) => isObject(x) && Object.keys(x).every(k => names.includes(k));
const isGuard = x => (x.signIn === undefined || isPlace(x.signIn)) && (x.network === undefined || inside(x.network));
const FIELDS = {
  schemaVersion: [x => x === 1, 'must be 1', true],
  site: [isPages, PAGES, false],
  address: [isAddress, 'must be the public address of the site without a path, such as "https://www.example.com"', false],
  pages: [x => isList(x, isPlace), 'must be a list of public pages that begin with "/". The others are found from them', false],
  closed: [x => only(x, ['pages', 'signIn', 'network']) && isList(x.pages, isPlace) && isGuard(x), 'must be { "pages", "signIn", "network" }: the addresses that nobody may find ("/desk/" means everything below it), the page where somebody signs in, and the file below this folder that limits the network. The last two can be left out', false],
  copy: [x => only(x, ['site', 'signIn', 'network']) && isPages(x.site) && isGuard(x), 'must be { "site", "signIn", "network" }: how the copy for tests is started, and what protects it, as in "closed"', false],
  exceptions: [x => Array.isArray(x) && x.every(isException(CHECKS)), 'must be a list of { check, finding, reason }', false],
};

// One spelling for an address on the site: letters such as Arabic ones can stand as they are or as %xx, and %xx in small or large letters.
const spelled = at => { try { const u = new URL(at, 'http://site.invalid'); return (u.pathname + u.search).replace(/%[0-9a-f]{2}/gi, x => x.toUpperCase()); } catch { return at; } };
const guard = g => ({ ...g, ...g.pages && { pages: g.pages.map(spelled) }, ...g.signIn && { signIn: spelled(g.signIn) } });
const inOneSpelling = s => ({ ...s, ...s.pages && { pages: s.pages.map(spelled) }, ...s.closed && { closed: guard(s.closed) }, ...s.copy && { copy: guard(s.copy) } });

// What the fields say together, and against the traits of the component.
function together(s, traits) {
  const says = [];
  if (!s.pages && !s.closed) says.push('there is neither "pages" nor "closed", so it says nothing about the site');
  if (s.pages && !s.address) says.push('address is missing, and there are public pages');
  if (!s.pages && traits.includes('public-website')) says.push('pages is missing, and this component is a public-website');
  if (!s.closed && traits.includes('closed-website')) says.push('closed is missing, and this component is a closed-website');
  return says.map(t => `${FILE}: ${t}`);
}

// { settings, faults: [text] }
function read(folder, traits = []) {
  const r = common.read(folder, FILE, FIELDS, ABOUT);
  return r.faults.length ? r : { settings: inOneSpelling(r.settings), faults: together(r.settings, traits) };
}

// "/desk/" and "/desk" both mean the page and everything below it, "/?id=3" only that page, also with more behind it.
const below = place => at => { if (place.includes('?')) return at === place || at.startsWith(`${place}&`); const own = place.replace(/\/$/, ''), path = at.split('?')[0]; return path === own || path.startsWith(`${own}/`); };
const isClosed = settings => { const all = (settings.closed?.pages ?? []).map(below); return at => at !== settings.closed?.signIn && all.some(f => f(at)); };

// The page where somebody signs in, also when it is told where to go on afterwards: "/sign-in?next=/desk/".
const isSignIn = (at, signIn) => signIn !== undefined && (at === signIn || at.split('?')[0] === signIn);

module.exports = { FILE, CHECKS, read, spelled, isClosed, isSignIn };
