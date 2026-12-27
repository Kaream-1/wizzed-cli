'use strict';
// From where a list of dependencies takes each part. The engine that reads the lists names the registry also for parts that come from
// somewhere else, for example from a branch with the same name and version, and it leaves out addresses that stand in a list directly.
// Without this, the wrong part would be judged. The forms were tried with the engine (docs/adr/0011).
const { hosts } = require('./registries.js');
const denoLock = require('./deno-lock.js');

const same = t => t.toLowerCase().replace(/[-_.]+/g, '-');
const URLS = /https?:\/\/[^\s"'<>,)}\]]+/g;
const OWN = { own: true };
// Only host and path: an address can hold a password.
function shown(address) {
  const a = address.replace(/^[a-z]+\+/, '');
  if (URL.canParse(a)) { const u = new URL(a); return u.host ? `${u.host}${u.pathname.replace(/\/$/, '')}` : u.protocol === 'file:' ? 'a file' : 'another place'; }
  return a.match(/^[\w.-]+@([\w.-]+:[\w./-]+)$/)?.[1] ?? 'another place';
}
const usual = (kind, address) => URL.canParse(address) && Boolean(hosts(kind)?.includes(new URL(address).host));
const from = (kind, address) => usual(kind, address) ? null : { from: shown(address) };

// --- Lists with [[package]] ---
const INDEX = /^(registry\+https:\/\/github\.com\/rust-lang\/crates\.io-index|sparse\+https:\/\/index\.crates\.io\/)$/;
function inTables(text) {
  const all = Map.groupBy(text.split(/^\[\[packages?\]\]\s*$/m).slice(1), b => same(b.match(/^name = "([^"]*)"/m)?.[1] ?? ''));
  return ({ kind, name, version }) => {
    const b = all.get(same(name))?.find(x => x.match(/^version = "([^"]*)"/m)?.[1] === version);
    if (!b) return null;
    if (/^source = \{ (virtual|editable|directory) =|^\[packages?\.directory\]|^directory = |^type = "directory"/m.test(b)) return OWN;
    const plain = b.match(/^source = "([^"]*)"/m)?.[1];
    if (plain) return INDEX.test(plain) ? null : { from: shown(plain) };
    const place = b.match(/^source = \{ (\w+) = "([^"]*)"/m);
    if (place) return place[1] === 'registry' ? from(kind, place[2]) : { from: shown(place[2]) };
    if (/^\[packages?\.(source|vcs|archive)\]|^(vcs|archive) = /m.test(b)) return { from: shown(b.slice(b.search(/^\[packages?\.(source|vcs|archive)\]|^(vcs|archive) = /m)).match(/url = "([^"]*)"/)?.[1] ?? '') };
    const index = b.match(/^index = "([^"]*)"/m)?.[1];
    return index ? from(kind, index) : null;
  };
}

// --- Lists with "source: hosted" ---
function inSources(text) {
  const all = new Map(text.split(/^(?=  \S.*:\s*$)/m).map(b => [b.match(/^  "?([^\s":]+)/)?.[1], b]));
  return ({ kind, name }) => {
    const b = all.get(name) ?? '', source = b.match(/^    source: (\w+)/m)?.[1], url = b.match(/^\s+url: "?([^"\s]+)/m)?.[1];
    return ['sdk', 'path'].includes(source) ? OWN : !url ? null : source === 'hosted' ? from(kind, url) : { from: shown(url) };
  };
}

// --- Lists in JSON ---
function inObject(text) {
  let j; try { j = JSON.parse(text); } catch { return () => null; }
  const all = Map.groupBy(Object.entries(j.packages ?? {}).filter(([k]) => k), ([k, v]) => v.name ?? k.split('node_modules/').pop()), groups = Object.values(j.dependencies ?? {});
  return ({ name, version }) => {
    const mine = (all.get(name) ?? []).filter(([, v]) => v.version === version);
    if (mine.some(([k]) => !k.includes('node_modules/')) || groups.some(g => g?.[name]?.type === 'Project')) return OWN;
    return mine.some(([, v]) => v.resolved?.startsWith('file:')) ? { from: 'a file' } : null;
  };
}

// A part of npm from another registry has its address there. Code that is imported from an address can bear the same name and version, but it
// is another part.
function inDeno(text) {
  let all; try { all = denoLock.read(text).npm; } catch { return () => null; }
  return ({ kind, name, version }) => { const p = all.find(x => x.address && x.kind === kind && x.name === name && x.version === version); return p ? from(kind, p.address) : null; };
}

// A module that a folder of the project replaces.
const inReplaced = text => ({ name }) => new RegExp(`^\\s*(?:replace\\s+)?${RegExp.escape(name)}(?:\\s+v\\S+)?\\s+=>\\s+\\.{0,2}[/\\\\]`, 'm').test(text) ? OWN : null;

// --- Everything else: an address with the name and the version of the part, at a host that is not the usual one ---
function inAddresses(text) {
  const all = [...new Set(text.match(URLS) ?? [])].filter(a => URL.canParse(a)).map(a => { const u = new URL(a); return { host: u.host, way: same(u.pathname.replace(/%2f/gi, '/').replace(/%40/g, '@')) }; });
  return ({ kind, name, version }) => {
    const known = hosts(kind), last = same(name.split('/').pop()), v = same(version ?? '');
    if (!known || !v) return null;
    const a = all.find(({ host, way }) => !known.includes(host) && (way.includes(`/${last}-${v}`) || way.includes(`/${last}/${v}`) || (way.includes(`/${last}/`) && way.includes(v))));
    return a ? { from: a.host } : null;
  };
}

// --- Plain lists of requirements, in which an address can stand for a part ---
const isPlain = file => /(^|\/)requirements[^/]*\.(txt|in)$/.test(file);
const plainLines = text => text.replace(/\\\r?\n/g, ' ').split(/\r?\n/).map(l => l.replace(/(^|\s)#.*$/, '').trim());
function direct(file, text) {
  if (!isPlain(file)) return [];
  return plainLines(text).flatMap(l => {
    const [, name, address] = l.match(/^(?:(?:-e|--editable)[ =]\s*)?(?:([\w.-]+)(?:\[[^\]]*\])?\s*@\s*)?((?:git|hg|svn|bzr)\+\S+|(?:https?|file):\S+|[^\s@]*\.(?:whl|zip|tar\.gz))(?:\s|$)/) ?? [];
    if (!address) return [];
    const [way, mark = ''] = address.split('#'), last = way.split('/').pop(), [base, version = null] = last.split('@');
    return [{ kind: '', name: name ?? mark.match(/egg=([\w.-]+)/)?.[1] ?? base, version, file }];
  });
}
function otherIndex(text) {
  for (const l of plainLines(text)) { const a = l.match(/^(?:-i|--index-url|--extra-index-url|-f|--find-links)[ =]\s*(\S+)/)?.[1]; if (a && !usual('PyPI', a)) return { from: shown(a) }; }
  return null;
}

// A function that tells of each part of one list: null = the usual registry, { own } = the project itself or its tools, { from } = another place.
function places(file, text) {
  const reads = [inAddresses(text)];
  if (denoLock.isList(file)) reads.splice(0, 1, inDeno(text));
  else if (file.endsWith('.json')) reads.unshift(inObject(text));
  else if (/^\[\[packages?\]\]\s*$/m.test(text)) reads.splice(0, 1, inTables(text));
  else if (/^    source: \w+\s*$/m.test(text)) reads.splice(0, 1, inSources(text));
  else if (/^module \S/m.test(text)) reads.unshift(inReplaced(text));
  else if (isPlain(file)) { const other = otherIndex(text); reads.unshift(() => other); }
  return part => part.version?.startsWith('workspace:') ? OWN : reads.reduce((found, read) => found ?? read(part), null);
}

module.exports = { places, direct };
