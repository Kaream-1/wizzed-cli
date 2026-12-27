'use strict';
// Runs the examples of a document that carry the mark, and compares them with what the document says (Spec 01, section 5.15).
//   <!-- wz:run -->                         every line of the next block is a command, and each must end with 0
//   <!-- wz:run exit=1 -->                  the last command must end with this code
//   <!-- wz:run with="program {file}" -->   the program gets the block as a file; its ending is the first word behind the fence
// In a block that begins with "$ ", only such lines are commands. The lines behind one are its output; "..." stands for any lines.
// A command is a list of words, as everywhere in wz (section 4.4). What only a shell would understand is a fault of the example.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { WzError } = require('./envelope.js');
const { git } = require('./git.js');

const MARK = 'wz:run', PROMPT = '$ ', ANY = ['...', '…'];

// The words of a line. Quotes hold a word together; nothing else has a meaning. { words } or { fault }
function split(text) {
  const words = [];
  let word = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"') {
      const end = text.indexOf(c, i + 1);
      if (end < 0) return { fault: `the quote ${c} does not end` };
      const inner = text.slice(i + 1, end);
      if (c === '"' && /[$`\\]/.test(inner)) return { fault: `${inner.match(/[$`\\]/)[0]} between double quotes needs a shell; use single quotes` };
      word = (word ?? '') + inner; i = end;
    } else if (/\s/.test(c)) { if (word !== null) words.push(word); word = null; } else if (/[|&;<>()$`\\*?]/.test(c) || (c === '~' && word === null)) return { fault: `"${c}" needs a shell` }; else word = (word ?? '') + c;
  }
  if (word !== null) words.push(word);
  return /^\w+=/.test(words[0] ?? '') ? { fault: 'a variable before the command needs a shell' } : { words };
}

// The options of a mark: { exit, with } or { fault }
function options(text) {
  const rest = text.slice(MARK.length), found = {};
  if (!text.startsWith(MARK) || (rest && !/^\s/.test(rest))) return { fault: `"${text}" is not a mark that wz knows` };
  const left = rest.replace(/\s+(?:exit=(\d{1,3})|with="([^"]+)")(?=\s|$)/g, (_, exit, program) => { if (exit) found.exit = +exit; else found.with = program; return ''; }).trim();
  return left ? { fault: `the mark says "${left}", which wz does not know` } : { exit: 0, ...found };
}

// The commands of a block: [{ text, expected }]. expected is null if the block states no output.
function commands(text) {
  const lines = text.replace(/\\\n\s*/g, '').split('\n'), first = lines.find(l => l.trim());
  if (!first?.startsWith(PROMPT)) return lines.map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => ({ text: l, expected: null }));
  const found = [];
  for (const l of lines) if (l.startsWith(PROMPT)) found.push({ text: l.slice(PROMPT.length).trim(), expected: [] }); else found.at(-1)?.expected.push(l);
  return found.map(c => ({ ...c, expected: c.expected.some(l => l.trim()) ? c.expected : null }));
}

// The marked examples of a text that was read: { examples: [{ line, what, … }], unmarked }. `what` is the same as long as the example is.
function find({ blocks, marks, between }) {
  const used = new Set(), found = marks.map(m => {
    const block = blocks.find(b => b.line > m.line), own = block && between(m.line, block.line) ? block : null, how = options(m.text);
    if (own) used.add(own);
    return { line: m.line, what: `${m.text}\n${own?.text ?? ''}`, ...how, fault: how.fault ?? (own ? null : 'no block of code follows the mark'), block: own };
  });
  return { examples: found, unmarked: blocks.length - used.size };
}

const tidy = lines => lines.map(l => l.trimEnd()).join('\n').replace(/^\n+|\n+$/g, '').split('\n');
function fits(expected, given) {
  const want = tidy(expected), have = tidy(given);
  // How far the output can be used up after each stated line; "..." makes every later place possible.
  let places = new Set([0]);
  for (const l of want) {
    if (ANY.includes(l.trim())) { const least = Math.min(...places); places = new Set(Array.from({ length: have.length - least + 1 }, (_, i) => least + i)); } else places = new Set([...places].filter(p => have[p] === l).map(p => p + 1));
    if (!places.size) return false;
  }
  return places.has(have.length);
}

// {} if the example gives what it says, { fault, kind } if not, { notRun: { reason, message } } if it could not run.
// `kind` says in which way it failed, without the output: so the same fault is known again at another commit.
async function run(example, { root, env, control, log, signal, seconds }) {
  if (example.fault) return { fault: example.fault, kind: 'mark' };
  let list = commands(example.block.text), file = null, cwd = root;
  const out = `${log}.example`, fault = (kind, message) => ({ kind, fault: message });
  if (example.with) {
    const ending = example.block.info.match(/^[A-Za-z0-9]+/)?.[0];
    file = `wz-example-${randomBytes(4).toString('hex')}${ending ? `.${ending}` : ''}`;
    fs.writeFileSync(path.join(root, file), `${example.block.text}\n`);
    list = [{ text: example.with, expected: null }];
  }
  if (!list.length) return fault('mark', 'the example holds no command');
  for (const [i, c] of list.entries()) {
    const { words, fault: unclear } = split(c.text), wanted = i === list.length - 1 ? example.exit : 0;
    if (unclear) return fault('shell', `"${c.text}": ${unclear}`);
    if (words[0] === 'cd' && words.length === 2) {
      const to = path.resolve(cwd, words[1]), way = path.relative(root, to);
      if (way.startsWith('..') || path.isAbsolute(way) || !fs.existsSync(to)) return fault('cd', `"${c.text}": this folder is not in the project`);
      cwd = to;
      continue;
    }
    fs.appendFileSync(log, `$ ${c.text}\n`);
    try {
      fs.rmSync(out, { force: true });
      const r = await control.run(words.map(w => file ? w.replaceAll('{file}', file) : w), { cwd, env, log: out, seconds, signal }), text = fs.readFileSync(out, 'utf8');
      fs.appendFileSync(log, text.replace(/(?<!\n)$/, '\n'));
      if (r.ended === 'stopped') return { notRun: { reason: 'stopped_by_person', message: 'stopped' } };
      if (r.ended === 'timeout') return fault('timeout', `"${c.text}" did not end within ${seconds} seconds`);
      if (r.exitCode !== wanted) return fault(`exit ${r.exitCode}`, `"${c.text}" ended with ${r.exitCode}, not with ${wanted}`);
      if (c.expected && !fits(c.expected, text.split(/\r?\n/))) return fault('output', `"${c.text}" gives another output than the document says`);
    } catch (e) {
      if (!(e instanceof WzError)) throw e;
      if (e.code === 'COMMAND_NOT_FOUND') return { notRun: { reason: `missing_need: ${words[0]}`, message: e.message } };
      return fault('start', `"${c.text}": ${e.message}`);
    } finally { fs.rmSync(out, { force: true }); }
  }
  return {};
}

// The files that are not part of the commit. What an example makes is removed after it, and nothing else.
const untracked = async root => new Set((await git(['ls-files', '--others', '-z'], { cwd: root })).stdout.split('\0').filter(Boolean));
async function removeNew(root, before) {
  for (const f of await untracked(root)) {
    if (before.has(f)) continue;
    fs.rmSync(path.join(root, f), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    for (let d = path.dirname(f); d !== '.'; d = path.dirname(d)) try { fs.rmdirSync(path.join(root, d)); } catch { break; } // Only an empty folder goes.
  }
}

module.exports = { find, split, fits, run, untracked, removeNew };
