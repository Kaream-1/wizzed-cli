'use strict';
// Which parts of a list of dependencies the project names itself, and which ones only come along with another part (R2-36). Some lists say
// it, some only together with the file beside them, some not at all. What is not known is never guessed: the answer is then null.
const path = require('path');
const denoLock = require('./deno-lock.js');

const any = (text, pattern) => [...text.matchAll(pattern)].map(m => m[1]);
// The same part in another spelling, as its registry understands it.
const KEY = { PyPI: n => n.toLowerCase().replace(/[-_.]+/g, '-'), NuGet: n => n.toLowerCase() };
const GROUPS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
// { name: wanted }, in which "wanted" can say that the part has another name: npm:real@1.0. Both count.
const real = (name, wanted) => [name, ...(typeof wanted === 'string' && wanted.match(/^npm:(@?[^@]+)@/)?.slice(1) || [])];
const inGroups = o => GROUPS.flatMap(g => Object.entries(o?.[g] ?? {})).flatMap(([n, wanted]) => real(n, wanted));
const object = text => { try { const o = JSON.parse(text); return o && typeof o === 'object' ? o : null; } catch { return null; } };

// Without a list of workspaces, because the parts that they name would be missing.
function inPackageFile(text) { const o = object(text ?? ''); return o && !o.workspaces ? inGroups(o) : null; }

function inPackageLock(text, beside) {
  const all = object(text)?.packages;
  if (!all) return inPackageFile(beside);
  const own = Object.entries(all).filter(([k]) => !k.includes('node_modules/')).map(([, v]) => v);
  return own.length ? own.flatMap(v => GROUPS.flatMap(g => Object.keys(v[g] ?? {}))).map(n => all[`node_modules/${n}`]?.name ?? n) : null;
}
const inNuget = text => { const all = object(text)?.dependencies; return all ? Object.values(all).flatMap(g => Object.entries(g)).filter(([, v]) => v.type === 'Direct').map(([n]) => n) : null; };
const inBun = text => { const all = object(text.replace(/,(?=\s*[}\]])/g, ''))?.workspaces; return all ? Object.values(all).flatMap(inGroups) : null; };

// The names stand below "dependencies:" and its like, for each project below "importers:", in old lists at the beginning of the line. A part
// with another name shows its real one in its version.
function inPnpm(text) {
  const names = []; let base = 0, group = false, found = false, name = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^( *)(?:'([^']+)'|"([^"]+)"|([^\s'"#-].*?)):(?:\s+(.*))?$/);
    if (!m) continue;
    const depth = m[1].length, key = m[2] ?? m[3] ?? m[4], value = (m[5] ?? '').replace(/^['"]/, '');
    if (!depth) base = key === 'importers' ? 4 : 0;
    if (depth <= base) { group = depth === base && /^(\w*[dD]ependencies|specifiers)$/.test(key); found ||= group; continue; }
    if (!group) continue;
    if (depth === base + 2) name = key;
    if (depth === base + 2 || key === 'version') names.push(name, value.match(/^(?:npm:|\/)?((?:@[^@/]+\/)?[^@/(:]+)[@/]\d/)?.[1] ?? name);
  }
  return found ? names : null;
}

// Yarn: from version 2 each project of the repository is an entry with its own parts. The old form names nobody.
function inYarn(text, beside) {
  if (!/^__metadata:/m.test(text)) return inPackageFile(beside);
  const own = text.split(/^(?=\S)/m).filter(b => /^"?[^\n]*@workspace:/.test(b));
  return own.length ? own.flatMap(b => [...b.matchAll(/^    "?([^"\s]+?)"?: "?([^"\n]*)"?$/gm)].flatMap(m => real(m[1], m[2]))) : null;
}

const tables = text => text.split(/^\[\[package\]\]\s*$/m).slice(1);
function inCargo(text) {
  const own = tables(text).filter(b => !/^source = /m.test(b));
  return own.length ? own.flatMap(b => any(b.match(/^dependencies = \[([^\]]*)\]/m)?.[1] ?? '', /"([^"\s]+)/g)) : null;
}
function inUv(text) {
  const own = tables(text).filter(b => /^source = \{ (virtual|editable) = /m.test(b));
  return own.length ? own.flatMap(b => any(b, /\{ name = "([^"]+)"/g)) : null;
}
// pyproject.toml beside the list of Poetry: its own tables, and those of the standard.
const STRINGS = /"(?:[^"\\\n]|\\.)*"|'[^'\n]*'/g, wanted = text => [...text.matchAll(STRINGS)].flatMap(m => m[0].slice(1, -1).match(/^\s*([A-Za-z0-9][\w.-]*)/)?.[1] ?? []);
function inPyproject(text) {
  if (text === null) return null;
  const all = text.split(/^(?=\[)/m).map(b => [b.match(/^\[+([^\]]+)\]/)?.[1].replace(/["'\s]/g, ''), b.replace(/^\[.*$/m, '')]);
  return all.flatMap(([name = '', body]) => /^tool\.poetry\.(group\.[^.]+\.)?(dev-)?dependencies$/.test(name) ? any(body, /^["']?([\w.-]+)["']?\s*=/gm)
    : /^tool\.poetry\.(group\.[^.]+\.)?(dev-)?dependencies\./.test(name) ? [name.split('dependencies.').pop()]
      : name === 'project' ? wanted(body.match(/^dependencies\s*=\s*\[((?:[^"'\]#]|"[^"\n]*"|'[^'\n]*'|#.*)*)\]/m)?.[1].replace(/#.*$/gm, '') ?? '')
        : /^(project\.optional-dependencies|dependency-groups)$/.test(name) ? wanted(body.replace(/\{[^}]*\}|#.*$/gm, '')) : []);
}

// A plain list of requirements says it only if the tool that wrote it notes "# via": who wants each part.
function inPlain(text) {
  const named = [], via = new Map(); let now = null, open = false;
  for (const line of text.split(/\r?\n/)) {
    const name = line.match(/^([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*(?:[=<>!~;@]|$)/)?.[1], said = line.match(/#\s*via\b(.*)$/)?.[1] ?? (open ? line.match(/^\s*#\s{2,}(\S.*)$/)?.[1] : undefined);
    if (name) { now = KEY.PyPI(name); via.set(now, []); }
    open = said !== undefined;
    if (open && now && said.trim()) via.get(now).push(...said.split(',').map(s => s.trim()).filter(s => s && !s.startsWith('-c ')));
  }
  if (![...via.values()].some(v => v.length)) return null;
  for (const [name, by] of via) if (!by.length || by.some(b => !via.has(KEY.PyPI(b)))) named.push(name);
  return named;
}

// "// indirect" stands behind a part that the project does not use itself. A part that takes the place of another one is named too.
function inGo(text) {
  const lines = text.replace(/^exclude\s*\([^)]*\)|^exclude .*$/gm, '');
  return [...[...lines.matchAll(/^\s*(?:require\s+)?([^\s/][^\s]*)\s+v\S+[ \t]*(\/\/.*)?$/gm)].filter(m => !/^\/\/\s*indirect\b/.test(m[2] ?? '')).map(m => m[1]), ...any(lines, /=>\s+([^\s./]\S*)\s+v/g)];
}
const inPub = text => text.split(/^(?=  \S.*:\s*$)/m).filter(b => /^    dependency: "?direct/m.test(b)).map(b => b.match(/^  "?([^\s":]+)/)[1]);

// The settings of the project stand below "workspace". What else is asked for stands in code: in that of the project, or in that of a part
// from JSR or from an address, and then the list does not tell in which.
function inDeno(text) {
  let list; try { list = denoLock.read(text); } catch { return null; }
  const { wanted: own, asked, others } = list, more = asked.filter(n => !own.includes(n));
  if (!own.length && !asked.length) return null;
  return others.length ? Object.assign([...own], { unsure: more }) : [...own, ...more];
}

// [names of the list, how it is read, the file beside it]
const FORMS = [
  [/^(package-lock|npm-shrinkwrap)\.json$/, inPackageLock, 'package.json'], [/^pnpm-lock\.yaml$/, inPnpm], [/^yarn\.lock$/, inYarn, 'package.json'], [/^bun\.lock$/, inBun],
  [/^packages\.lock\.json$/, inNuget], [/^Cargo\.lock$/, inCargo], [/^uv\.lock$/, inUv], [/^poetry\.lock$/, (text, beside) => inPyproject(beside), 'pyproject.toml'],
  [/^requirements[^/]*\.txt$/, inPlain], [/^go\.mod$/, inGo], [/^pubspec\.lock$/, inPub], [/^deno\.lock$/, inDeno],
];
const formOf = file => FORMS.find(([name]) => name.test(path.posix.basename(file)));
// The file beside a list that is needed to read it, or null.
const beside = file => { const other = formOf(file)?.[2]; return other ? path.posix.join(path.posix.dirname(file), other) : null; };

// A function that tells of each part of one list whether the project names it: true, false, or null if that cannot be known.
// `other` is the text of the file beside it, or null.
function named(file, text, other) {
  const names = formOf(file)?.[1](text, other) ?? null, sets = {};
  return ({ kind, name }) => { if (!names || names.unsure?.includes(name)) return null; const key = KEY[kind] ?? (n => n); return (sets[kind] ??= new Set(names.map(key))).has(key(name)); };
}

module.exports = { beside, named };
