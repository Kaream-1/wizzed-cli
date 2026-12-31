'use strict';
// The design file (R6-23) and the component library (R6-24). The program of the format's maker reads the file; the library is our own question.
const fs = require('fs'), path = require('path');
const { engine } = require('../common/engine.js');

const LIBRARIES = require('./libraries.json');
const LIBRARY = /^component-library:[ \t]*["']?(.+?)["']?[ \t]*\r?$/m, HEAD = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/;
// What the maker calls a warning and what counts as a fault here: each means that a value is wrong, or missing and then invented.
const FAULTS = ['contrast-ratio', 'missing-primary', 'missing-typography', 'unknown-key', 'token-like-ignored'];
const LEFT_OUT = /^(\..*|node_modules|bower_components|vendor|dist|build|out|coverage)$/, READ = /\.(html?|css|scss|less|js|mjs|cjs|jsx|ts|mts|tsx|vue|svelte|astro|php|erb|twig|liquid|hbs|ejs)$/i, MOST = 1_000_000;

const libraryOf = text => HEAD.exec(text)?.[1].match(LIBRARY)?.[1].trim() ?? null;
const plain = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');
const pattern = part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\*', '[^/"\'@]+');
const KNOWN = Object.entries(LIBRARIES).map(([name, { parts, builtOn = [] }]) => ({ name, builtOn, part: new RegExp(`^(?:${parts.map(pattern).join('|')})$`),
  // An address of a public place for packages, such as https://unpkg.com/bulma@1.0/css/bulma.css
  address: new RegExp(`https?://[^\\s"'\`]*?/(?:npm/|ajax/libs/)?(${parts.map(pattern).join('|')})(?=[@/])`, 'i') }));

function* filesIn(folder, inner = '') {
  for (const e of fs.readdirSync(path.join(folder, inner), { withFileTypes: true })) {
    const name = inner ? `${inner}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!LEFT_OUT.test(e.name)) yield* filesIn(folder, name); } else if (e.isFile()) yield name;
  }
}

// Every known library that the component asks for: [{ name, part, file }]
function librariesIn(folder) {
  const found = [];
  for (const file of filesIn(folder)) {
    if (path.posix.basename(file) === 'package.json') {
      let value;
      try { value = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')); } catch { continue; }
      for (const part of Object.keys({ ...value.dependencies, ...value.devDependencies, ...value.peerDependencies })) for (const k of KNOWN) if (k.part.test(part)) found.push({ name: k.name, part, file });
    } else if (READ.test(file) && fs.statSync(path.join(folder, file)).size < MOST) {
      const text = fs.readFileSync(path.join(folder, file), 'utf8');
      if (/https?:\/\//.test(text)) for (const k of KNOWN) { const m = k.address.exec(text); if (m) found.push({ name: k.name, part: m[1], file }); }
    }
  }
  return found;
}

function secondLibraries(folder, named) {
  const own = KNOWN.find(k => [k.name, ...LIBRARIES[k.name].parts].some(n => plain(n) === plain(named))), allowed = [own?.name, ...own?.builtOn ?? []];
  const seen = new Map();
  for (const f of librariesIn(folder)) if (!allowed.includes(f.name) && !seen.has(f.name)) seen.set(f.name, f);
  return [...seen.values()].map(f => `a second component library: ${f.name} (${f.part} in ${f.file}), and the design file names ${JSON.stringify(named)}`);
}

const file = (folder, settings) => path.join(folder, settings.design);

// { faults, notes }
async function checkFile(folder, settings) {
  const at = file(folder, settings);
  if (!fs.existsSync(at)) return { faults: [`${settings.design} is missing: the design file with colours, type, spacing and rules`], notes: [] };
  const text = fs.readFileSync(at, 'utf8'), { findings } = JSON.parse((await engine('design-file', ['lint', '--format', 'json', at], { accept: [0, 1] })).stdout);
  const says = f => `${settings.design}: ${f.rule}: ${f.message}${f.path ? ` (${f.path})` : ''}`, serious = f => f.severity === 'error' || FAULTS.includes(f.rule);
  const faults = findings.filter(serious).map(says), notes = findings.filter(f => !serious(f)).map(says), named = libraryOf(text);
  if (!faults.length) { const t = await tokens(folder, settings); if (!t.distances.length) faults.push(`${settings.design}: it names no spacing`); }
  if (named === null) faults.push(`${settings.design}: component-library is missing in its head: the name of the one component library, or "none"`);
  faults.push(...secondLibraries(folder, named ?? 'none'));
  return { faults, notes };
}

const leaves = x => x && typeof x === 'object' ? '$value' in x ? [x.$value] : Object.values(x).flatMap(leaves) : [];
// Lengths in pixels; what depends on the screen or the text around it is left out.
const px = v => { const [, n, unit] = String(typeof v === 'object' && v ? `${v.value}${v.unit}` : v).match(/^(-?[\d.]+)(px|rem|em)?$/) ?? []; return n === undefined ? null : Number(n) * (unit === 'rem' || unit === 'em' ? 16 : 1); };
const lengths = list => [...new Set(list.map(px).filter(n => n !== null))];

// The values of the design file, for comparing them with the pages: { colours: ["#rrggbb"], fonts, sizes, corners, distances }
async function tokens(folder, settings) {
  const all = JSON.parse((await engine('design-file', ['export', '--format', 'dtcg', file(folder, settings)])).stdout), type = leaves(all.typography);
  return {
    colours: leaves(all.color).map(c => c.hex.toLowerCase()), fonts: [...new Set(type.flatMap(t => t.fontFamily ? [[t.fontFamily].flat()[0].split(',')[0].replace(/["']/g, '').trim().toLowerCase()] : []))],
    sizes: lengths(type.map(t => t.fontSize)), corners: lengths(leaves(all.rounded)), distances: lengths(leaves(all.spacing)),
  };
}

module.exports = { checkFile, tokens, libraryOf, librariesIn, secondLibraries };
