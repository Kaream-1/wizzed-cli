'use strict';
// The rules for the search in the own code (R6-21): those of the maker, which lie in the folder of the engine as they came, and our own.
// The program takes one file with rules, so the ones that are needed are put together as text, for this one run. Nothing of them is stored.
const fs = require('fs'), path = require('path');

// The name of a language in the program, and the names by which rules mean it.
const LANGUAGES = {
  javascript: ['js', 'javascript'], typescript: ['ts', 'typescript'], python: ['py', 'python', 'python3'], php: ['php'], java: ['java'], go: ['go', 'golang'], csharp: ['csharp', 'c#', 'cs'], ruby: ['ruby', 'rb'],
  kotlin: ['kt', 'kotlin'], swift: ['swift'], scala: ['scala'], rust: ['rust', 'rs'], c: ['c'], cpp: ['cpp', 'c++'], bash: ['bash', 'sh'], html: ['html'],
};
const ENDINGS = {
  js: 'javascript', cjs: 'javascript', mjs: 'javascript', jsx: 'javascript', ts: 'typescript', cts: 'typescript', mts: 'typescript', tsx: 'typescript', py: 'python', pyw: 'python', php: 'php', phtml: 'php', java: 'java', go: 'go', cs: 'csharp', rb: 'ruby', erb: 'html',
  kt: 'kotlin', kts: 'kotlin', swift: 'swift', scala: 'scala', rs: 'rust', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', sh: 'bash', bash: 'bash', html: 'html', htm: 'html',
};
const languageOf = file => ENDINGS[path.extname(file).slice(1).toLowerCase()] ?? null;

// The rules of one file, each as text that begins with "- " in the first column. A file with something else than a list of rules has none.
function split(text) {
  const lines = text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').split('\n'), start = lines.findIndex(l => /^rules:\s*(#.*)?$/.test(l)), first = lines.findIndex((l, i) => i > start && /^\s*- /.test(l));
  if (start < 0 || first < 0) return [];
  const indent = lines[first].search(/\S/), out = [];
  for (const line of lines.slice(first)) {
    if (line.trim() && line.search(/\S/) < indent) { if (/^\s*#/.test(line)) continue; break; }
    if (line.startsWith(`${' '.repeat(indent)}- `)) out.push([]);
    out.at(-1).push(line.slice(indent));
  }
  return out.map(l => l.join('\n').trimEnd());
}

const listed = (rule, name) => { const m = new RegExp(`^  ${name}:[ \\t]*(.*)((?:\\n[ \\t]+- .*|\\n[ \\t]*#.*)*)`, 'm').exec(rule); return m ? [...m[1].replace(/#.*/, '').split(/[[\],\s]+/), ...m[2].split('\n').map(l => /^[ \t]+- (.*?)[ \t]*(#.*)?$/.exec(l)?.[1])].filter(Boolean).map(w => w.replace(/^["']|["']$/g, '').toLowerCase()) : []; };
const idOf = rule => /^(?:- |  )id:[ \t]*["']?([\w.-]+)/m.exec(rule)?.[1];

// Rules of the maker that are not used. Those of which the maker says that their alarms are uncertain (confidence LOW) were wrong on nine of thirty
// sound cases, and with our own rules they find nothing more.
const LEFT_OUT = { 'express-path-join-resolve-traversal': 'it also speaks where path.basename is used; js-path of our own finds the fault' };
const certain = (id, rule) => !/^    confidence:[ \t]*["']?LOW\b/m.test(rule) && !Object.hasOwn(LEFT_OUT, id);

function* files(folder) {
  for (const e of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
    const at = path.join(folder, e.name);
    if (e.isDirectory()) yield* files(at); else if (/(?<!\.test|\.fixed)\.ya?ml$/.test(e.name)) yield at;
  }
}

// { text, ids: Map id → { from } } of all rules about security in these folders for these languages. `folders`: [[name, folder]]
function together(folders, languages, wanted = certain) {
  const names = new Set(languages.flatMap(l => LANGUAGES[l])), found = [], ids = new Map();
  for (const [from, folder] of folders) for (const file of files(folder)) for (const rule of split(fs.readFileSync(file, 'utf8'))) {
    const id = idOf(rule);
    if (!id || ids.has(id) || !/^    category:[ \t]*["']?security\b/m.test(rule) || !listed(rule, 'languages').some(l => names.has(l)) || !wanted(id, rule)) continue;
    ids.set(id, { from }); found.push(rule);
  }
  return { text: `rules:\n${found.join('\n')}\n`, ids };
}

module.exports = { LANGUAGES, LEFT_OUT, languageOf, split, together };
