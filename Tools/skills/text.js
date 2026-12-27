'use strict';
// Reads the text of a skill (SKILL.md, https://agentskills.io/specification) and our own formats around it.
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { check, invalid } = require('../../core/schema-check.js');
const { commands, GLOBAL } = require('../../core/cli.js');

const lines = text => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

// { fields, body, bodyLine, faults }. Only what the head of a skill needs of YAML: one line or indented lines for each field.
function parts(source) {
  const text = lines(source), head = text.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!head) return { fields: {}, body: text, bodyLine: 1, faults: ['has no head between two lines "---"'] };
  const fields = {}, faults = [], plain = new Set();
  let last = null;
  for (const line of head[1].split('\n')) {
    const field = line.match(/^([A-Za-z][\w-]*):(?:[ \t]+(.*?))?[ \t]*$/);
    if (field) {
      last = field[1];
      let value = field[2] ?? '';
      if (/^[>|][+-]?$/.test(value)) value = '';
      else if (/^"/.test(value)) { try { value = JSON.parse(value); } catch { faults.push(`the field ${last} has wrong quotation marks`); } }
      else if (/^'/.test(value)) { if (/^'(?:[^']|'')*'$/.test(value)) value = value.slice(1, -1).replaceAll("''", "'"); else faults.push(`the field ${last} has wrong quotation marks`); }
      else plain.add(last);
      fields[last] = value;
    } else if (last && /^[ \t]+\S/.test(line)) fields[last] = `${fields[last]} ${line.trim()}`.trim();
    else if (line.trim() && !line.startsWith('#')) faults.push(`the line ${JSON.stringify(line)} of its head is not understood`);
  }
  // An agent that reads YAML strictly does not load such a skill, and says nothing.
  if (plain.has('description') && /: | #|^[[\]{}&*!|>%@`,?-]/.test(fields.description)) faults.push('its description needs quotation marks, because it holds signs with a meaning in YAML');
  return { fields, body: text.slice(head[0].length), bodyLine: head[0].split('\n').length, faults };
}

// Sentences of the running text: [{ line, text }]. Blocks of code are left out.
function sentences(body, first = 1) {
  const found = [];
  let group = null, fence = null;
  const end = () => {
    if (group) {
      const codes = [], text = group.text.replace(/(`+)(.+?)\1/g, all => `\u0000${codes.push(all) - 1}\u0000`);
      for (const s of text.split(/(?<=[.!?;])\s+/)) found.push({ line: group.line, text: s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[i]) });
    }
    group = null;
  };
  body.split('\n').forEach((line, i) => {
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (fence) { if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null; return; }
    if (mark) { end(); fence = mark; return; }
    if (!line.trim()) return end();
    if (/^\s*(?:[-*+]|\d+[.)]|\|)(?:\s|$)|^\s{0,3}(?:#{1,6}\s|\|)/.test(line)) end();
    if (/^\s{0,3}#{1,6}\s/.test(line)) { group = { line: first + i, text: line.trim() }; return end(); }
    group = group ? { line: group.line, text: `${group.text} ${line.trim()}` } : { line: first + i, text: line.trim() };
  });
  end();
  return found;
}

// Whether the words in `code` name something that enforces a rule: a command that wz has, or a check of the project.
function enforces(code) {
  if (/^check:[a-z0-9][a-z0-9.-]*$/.test(code)) return true;
  const [program, second] = code.trim().split(/\s+/);
  return program === 'wz' && second !== undefined && (Object.hasOwn(commands, second) || (second.startsWith('--') && Object.hasOwn(GLOBAL, second.slice(2))));
}
const STRONG = /\b(must|guarantee[sd]?)\b/i;
// [{ line, text, named }]: every sentence with a "must", and whether it names what enforces it (R3-03).
const promises = (body, first) => sentences(body, first).filter(s => STRONG.test(s.text.replace(/(`+)(.+?)\1/g, '')))
  .map(s => ({ ...s, named: [...s.text.matchAll(/(`+)(.+?)\1/g)].some(m => enforces(m[2])) }));

function filesIn(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(folder, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort();
}
// One checksum for all files of a folder that `wanted` accepts. Line breaks do not count: Git may change them.
function sumOf(folder, wanted = () => true) {
  const sum = createHash('sha256');
  for (const file of filesIn(folder).filter(wanted)) sum.update(`${file}\0${fs.readFileSync(path.join(folder, file), 'latin1').replaceAll('\r\n', '\n')}\0`);
  return sum.digest('hex');
}
const isTrial = file => file.startsWith('trials/');
const casesSum = folder => sumOf(folder, f => !isTrial(f));

// Reads one of the three formats of this folder. `more` finds what a schema cannot express.
const schemas = Object.fromEntries(['origins', 'cases', 'trial'].map(k => [k, JSON.parse(fs.readFileSync(path.join(__dirname, `${k}.schema.json`), 'utf8'))]));
const twice = (list, key, place) => list.flatMap((x, i) => list.findIndex(y => y[key] === x[key]) < i ? [{ path: `${place}[${i}].${key}`, message: `"${x[key]}" is there twice` }] : []);
const more = {
  origins: v => twice(v.skills, 'path', 'skills'),
  cases: v => [...twice(v.cases, 'id', 'cases'), ...v.cases.flatMap((c, i) => [
    ...twice(c.checks, 'id', `cases[${i}].checks`),
    ...c.checks.flatMap((k, n) => {
      const place = `cases[${i}].checks[${n}]`;
      if (k.id === 'starts') return [{ path: `${place}.id`, message: '"starts" is the name of the frame\'s own criterion' }];
      if ((k.run === undefined) === (k.answer === undefined)) return [{ path: place, message: 'needs either "run" or "answer"' }];
      if (k.answer !== undefined) try { new RegExp(k.answer, 'imu'); } catch (e) { return [{ path: `${place}.answer`, message: e.message }]; }
      return [];
    })])],
  trial: v => twice(v.texts, 'name', 'texts'),
};
function read(kind, file, label) {
  let value;
  try { value = JSON.parse(lines(fs.readFileSync(file, 'utf8'))); } catch (e) { throw invalid(label, [{ message: e.code === 'ENOENT' ? 'does not exist' : `is not valid JSON: ${e.message}` }]); }
  const faults = check(schemas[kind], value), all = faults.length ? faults : more[kind](value);
  if (all.length) throw invalid(label, all);
  return value;
}

module.exports = { parts, promises, filesIn, sumOf, casesSum, read, schemas };
