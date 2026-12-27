'use strict';
// Compares the driving guide in skills/wizzed/ with this release (R3-58, R3-59): every command, option, skill, kind of file and exit code
// has its place there, nothing in it is missing here, and each step names who does it. It proves that everything is named, not that the
// text is right. docs/develop.md, "The driving guide", says how the guide is written. It starts nothing and changes nothing.
const fs = require('fs'), path = require('path');
const { commands, GLOBAL } = require('../core/cli.js');
const { EXIT } = require('../core/envelope.js');
const { PARTS } = require('../core/guide.js');
const schemaCheck = require('../core/schema-check.js');
const { names } = require('./list-entry-points.js');

const root = path.join(__dirname, '..'), GUIDE = 'skills/wizzed/guide', SKILL = 'skills/wizzed/SKILL.md', BLOCK = 'templates/agents-block.md', LINES = 200, SKILL_LINES = 40;
const STEP = ['Step', 'Who', 'Command', 'Leaves behind', 'Finished when', 'Then'], WHO = ['owner', 'you', 'wz', 'session'];
const THING = ['New thing', 'Needed when', 'Not when', 'Made by', 'Lies in', 'Checked by', 'Yes from'];
const LIMITS = 'What this release cannot do';
const at = file => path.join(root, file), faults = [], bare = cell => cell.replace(/^`(.*)`$/, '$1');

// { lines, tables: [{ line, head, rows: [{ line, cells }] }], blocks: [{ line, info, text }], spans: [{ line, text }], headings: [{ line, text }] }
function read(file) {
  const lines = fs.readFileSync(at(file), 'utf8').replaceAll('\r\n', '\n').trimEnd().split('\n'), found = { file, lines, tables: [], blocks: [], spans: [], headings: [], prose: [] };
  let block = null, table = null;
  lines.forEach((text, i) => {
    const line = i + 1, fence = text.match(/^\s*```(.*)$/);
    if (fence) { if (block) { found.blocks.push(block); block = null; } else block = { line, info: fence[1].trim(), text: '' }; table = null; return; }
    if (block) { block.text += `${text}\n`; return; }
    found.prose.push({ line, text });
    found.spans.push(...[...text.matchAll(/`([^`]+)`/g)].map(m => ({ line, text: m[1] })));
    if (/^#+ /.test(text)) found.headings.push({ line, text: text.replace(/^#+ /, '') });
    if (!text.startsWith('|')) { table = null; return; }
    const cells = text.replace(/^\||\|\s*$/g, '').split('|').map(c => c.trim());
    if (!table) found.tables.push(table = { line, head: cells, rows: [] });
    else if (!cells.every(c => /^:?-+:?$/.test(c))) table.rows.push({ line, cells });
  });
  if (block) faults.push(`${file}:${block.line}: this block has no end`);
  return found;
}

const files = fs.existsSync(at(GUIDE)) ? fs.readdirSync(at(GUIDE)).sort() : [];
for (const p of Object.keys(PARTS)) if (!files.includes(`${p}.md`)) faults.push(`${GUIDE}/${p}.md: this part is missing`);
for (const f of files) if (!Object.hasOwn(PARTS, f.replace(/\.md$/, ''))) faults.push(`${GUIDE}/${f}: "wz --guide" has no such part`);
const guide = files.map(f => read(`${GUIDE}/${f}`)), beside = [SKILL, BLOCK].filter(f => fs.existsSync(at(f)) || !faults.push(`${f}: is missing`)).map(read);
for (const g of [...guide, ...beside]) {
  const most = g.file === SKILL ? SKILL_LINES : LINES - 1;
  if (g.lines.length > most) faults.push(`${g.file}: has ${g.lines.length} lines, at most ${most}`);
}
const part = name => guide.find(g => g.file === `${GUIDE}/${name}.md`);

// --- Commands and options, in both directions
const real = new Set(names), installer = [...real].filter(n => n.startsWith('wz-install --')).map(n => n.slice(13)), inGuide = new Set();
const anyOption = new Set([...real].flatMap(n => n.match(/ --([a-z-]+)$/)?.[1] ?? []));
// The words of one call: { command, options }. "{wz}" and "wz" mean the same.
function call(text, place, said) {
  const [program, ...rest] = text.replaceAll('{wz}', 'wz').trim().split(/\s+/), options = rest.flatMap(w => w.match(/^--([a-z-]+)$/)?.[1] ?? []);
  if (program === 'wz-install') {
    said.add('wz-install');
    for (const o of options) if (installer.includes(o)) said.add(`wz-install --${o}`); else faults.push(`${place}: wz-install has no option --${o}`);
  } else if (program === 'wz') {
    const first = rest[0] ?? '', command = first.startsWith('-') ? null : first;
    if (command !== null && command !== '' && !Object.hasOwn(commands, command)) { faults.push(`${place}: wz has no command "${command}"`); return; }
    if (command) said.add(`wz ${command}`);
    for (const o of options) {
      if (command && Object.hasOwn(commands[command].options ?? {}, o)) said.add(`wz ${command} --${o}`);
      else if (Object.hasOwn(GLOBAL, o)) said.add(`wz --${o}`);
      else faults.push(`${place}: ${command ? `"wz ${command}"` : 'wz'} has no option --${o}`);
    }
    if (options.includes('guide') && rest[1] && !rest[1].startsWith('<') && !Object.hasOwn(PARTS, rest[1])) faults.push(`${place}: the guide has no part "${rest[1]}"`);
  } else if (/^--[a-z]/.test(program) && !anyOption.has(program.slice(2))) faults.push(`${place}: nothing has the option ${program}`);
}
const upper = new Set([...real].filter(n => /^[A-Z][A-Z0-9_]+$/.test(n)));
for (const g of [...guide, ...beside]) {
  // What only the start skill or the block names has no place in the guide yet.
  const said = guide.includes(g) ? inGuide : new Set(), place = line => `${g.file}:${line}`;
  for (const s of g.spans) {
    call(s.text, place(s.line), said);
    if (/^[A-Z][A-Z0-9]*_[A-Z0-9_]*[A-Z0-9]$|^[A-Z]{4,}$/.test(s.text) && !upper.has(s.text)) faults.push(`${place(s.line)}: this release has no code or setting ${s.text}`);
    const own = s.text.match(/^<release>\/([^<]*)$/)?.[1];
    if (own !== undefined && !fs.existsSync(at(own))) faults.push(`${place(s.line)}: the release has no ${own}`);
  }
  for (const b of g.blocks) b.text.split('\n').forEach((l, i) => { if (/^\s*(\{wz\}|wz|wz-install)\s/.test(l)) call(l, place(b.line + i + 1), said); });
  for (const { line, text } of g.prose) if (/\]\((?!#)/.test(text.replace(/`[^`]*`/g, ''))) faults.push(`${place(line)}: leads out of the guide, which needs no other document`);
}
for (const n of real) if (/^wz(-install)?( |$)/.test(n) && !inGuide.has(n)) faults.push(`${GUIDE}: ${n} has no place in the guide`);

// --- Tables with one row for each thing of the release
function compare(name, head, wanted, what) {
  const g = part(name), table = g?.tables.find(t => t.head[0] === head);
  if (!table) { faults.push(`${GUIDE}/${name}.md: has no table "${head}"`); return; }
  const there = table.rows.map(r => bare(r.cells[0]));
  for (const w of wanted) if (!there.includes(w)) faults.push(`${GUIDE}/${name}.md: ${what} ${w} has no row in the table "${head}"`);
  table.rows.forEach((r, i) => {
    if (!wanted.includes(there[i])) faults.push(`${g.file}:${r.line}: this release has no ${what.replace(/^the /, '')} ${there[i]}`);
    else if (there.indexOf(there[i]) < i) faults.push(`${g.file}:${r.line}: ${what} ${there[i]} is there twice`);
  });
}
const kinds = fs.readdirSync(at('schema')).filter(f => f.endsWith('.schema.json')).map(f => f.slice(0, -12));
compare('trouble', 'Exit', Object.values(EXIT).map(String), 'the exit code');
compare('find', 'Kind of file', kinds, 'the kind of file');
compare('find', 'Skill', fs.readdirSync(at('skills'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name), 'the skill');
if (part('start') && !part('start').headings.some(h => h.text === LIMITS)) faults.push(`${GUIDE}/start.md: has no section "${LIMITS}"`);

// --- Rows are whole; each step says who does it and with which command
for (const g of guide) for (const t of g.tables) {
  const wanted = { Step: STEP, 'New thing': THING }[t.head[0]];
  if (wanted && t.head.join('|') !== wanted.join('|')) faults.push(`${g.file}:${t.line}: this table needs the columns ${wanted.join(', ')}`);
  for (const { line, cells } of t.rows) {
    if (cells.length !== t.head.length) faults.push(`${g.file}:${line}: has ${cells.length} cells under ${t.head.length} columns`);
    t.head.forEach((h, i) => { if (/^[-–]?$/.test(cells[i] ?? '')) faults.push(`${g.file}:${line}: "${h}" is empty`); });
    if (wanted !== STEP) continue;
    if (cells[1] && !WHO.includes(cells[1])) faults.push(`${g.file}:${line}: "${cells[1]}" is none of ${WHO.join(', ')}`);
    if (cells[2] && !/`[^`]+`/.test(cells[2])) faults.push(`${g.file}:${line}: names no command`);
  }
}
if (!guide.some(g => g.tables.some(t => t.head[0] === 'Step'))) faults.push(`${GUIDE}: has no table of steps`);

// --- New things: each has a section with a valid example, or with a template of the release
const create = part('create'), things = create?.tables.find(t => t.head[0] === 'New thing');
if (create && !things) faults.push(`${create.file}: has no table "New thing"`);
for (const { line, cells: [thing] } of things?.rows ?? []) {
  const i = create.headings.findIndex(h => h.text === thing);
  if (i < 0) { faults.push(`${create.file}:${line}: "${thing}" has no section with an example`); continue; }
  const from = create.headings[i].line, to = create.headings[i + 1]?.line ?? Infinity, inside = x => x.line > from && x.line < to;
  if (!create.blocks.some(inside) && !create.spans.some(s => inside(s) && s.text.startsWith('<release>/templates/'))) faults.push(`${create.file}:${from}: "${thing}" has no example`);
}
for (const g of guide) for (const b of g.blocks.filter(x => /^json\b/.test(x.info))) {
  const [kind, field] = (b.info.split(/\s+/)[1] ?? '').split('.'), place = `${g.file}:${b.line}`;
  if (!kinds.includes(kind)) { faults.push(`${place}: names no kind of file that this release has: "${kind}"`); continue; }
  let value;
  try { value = JSON.parse(b.text); } catch (e) { faults.push(`${place}: is not valid JSON: ${e.message}`); continue; }
  const whole = JSON.parse(fs.readFileSync(at(`schema/${kind}.schema.json`), 'utf8')), items = field && whole.properties[field]?.items;
  if (field && !items) { faults.push(`${place}: "${kind}" has no list "${field}"`); continue; }
  faults.push(...schemaCheck.check(items ? { ...items, $defs: whole.$defs } : whole, value).map(f => `${place}: ${f.path} ${f.message}`));
}

if (faults.length) { console.log(`${faults.join('\n')}\n${faults.length} ${faults.length === 1 ? 'error' : 'errors'}`); process.exitCode = 1; }
else console.log(`no errors: ${guide.length} parts, ${inGuide.size} commands and options, ${kinds.length} kinds of file`);
