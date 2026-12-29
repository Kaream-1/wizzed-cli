'use strict';
// node engines/ask-server.js <program> [<words>…] -- <question.json> | --version     named by the start words of the engine "places"
// A language server speaks over its standard input and output and stays open. This starts one, asks one question, prints one JSON and ends it.
// The question: { files: { <path>: <language> }, settings, errors: [<path>…] }, or in place of `errors` { name, file or null }. It knows no language.
// The answer: { errors: [{ file, line, severity, code, message }] }, or { places: [{ file, line, depth }], definition, users: [{ file, line }] }.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');

const READERS = 8;
const uriOf = file => pathToFileURL(path.resolve(file)).href;
const key = p => `${p.file}\0${p.line}\0${p.character}`;
const flat = message => typeof message === 'string' ? message : message.value;

// Never a way to other programs: such a server likes to fetch libraries by itself, with the tools it finds on the path.
const closedEnv = () => Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k, /^path$/i.test(k) ? '' : v]));

function connect([program, ...words], settings) {
  const child = spawn(program, words, { env: closedEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] }), waiting = new Map();
  let kept = Buffer.alloc(0), last = 0, over = null;
  const fail = e => { over ??= e; for (const { no } of waiting.values()) no(over); waiting.clear(); };
  const send = m => { const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...m })); child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`); child.stdin.write(body); };
  function take(m) {
    if (m.method !== undefined) {
      if (m.id !== undefined) send({ id: m.id, result: m.method === 'workspace/configuration' ? m.params.items.map(() => settings) : null });
      return;
    }
    const one = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error) one?.no(new Error(`the server refused "${one.method}": ${m.error.message}`)); else one?.ok(m.result);
  }
  child.stdout.on('data', data => {
    kept = Buffer.concat([kept, data]);
    for (let head; (head = kept.indexOf('\r\n\r\n')) >= 0;) {
      const length = +/^content-length: *(\d+)/im.exec(kept.subarray(0, head).toString('latin1'))?.[1], end = head + 4 + length;
      if (!Number.isInteger(length)) return fail(new Error('the server does not speak the usual form'));
      if (kept.length < end) return;
      const body = kept.subarray(head + 4, end); kept = kept.subarray(end);
      try { take(JSON.parse(body)); } catch (e) { return fail(e); }
    }
  });
  child.stdin.on('error', () => {}); // The end of the server says why.
  child.on('error', fail).on('exit', code => fail(new Error(`the server ended by itself with ${code}`)));
  return {
    tell: (method, params) => send({ method, params }),
    ask: (method, params) => new Promise((ok, no) => { if (over) return no(over); waiting.set(++last, { ok, no, method }); send({ id: last, method, params }); }),
    end: () => child.kill(),
  };
}

async function open(server) {
  const root = process.cwd(), folder = { uri: uriOf(root), name: 'project' };
  const { capabilities, serverInfo } = await server.ask('initialize', {
    processId: process.pid, rootUri: folder.uri, workspaceFolders: [folder],
    capabilities: { workspace: { configuration: true, workspaceFolders: true }, textDocument: { diagnostic: {}, definition: {}, references: {}, documentSymbol: { hierarchicalDocumentSymbolSupport: true } } },
  });
  server.tell('initialized', {});
  return { server, capabilities, serverInfo, root };
}

// The text of each file as it lies here now, given to the server once.
function reader(server, languages) {
  const texts = new Map();
  return file => {
    if (!texts.has(file)) {
      const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
      texts.set(file, text);
      server.tell('textDocument/didOpen', { textDocument: { uri: uriOf(file), languageId: languages[file], version: 1, text } });
    }
    return texts.get(file);
  };
}

async function errorsIn({ server, capabilities }, { files, errors }) {
  if (!capabilities.diagnosticProvider) throw new Error('the server gives no errors when it is asked');
  const read = reader(server, files), found = [];
  for (const file of errors) read(file);
  for (const file of errors) {
    const { items } = await server.ask('textDocument/diagnostic', { textDocument: { uri: uriOf(file) } });
    if (!Array.isArray(items)) throw new Error(`the server gave no list for ${file}`);
    for (const d of items) found.push({ file, line: d.range.start.line + 1, severity: d.severity ?? 1, code: d.code ?? null, message: flat(d.message) });
  }
  return { errors: found };
}

// Every place where the name stands as a whole word: [{ file, line, character }], counted from 0 as the server does.
function wordsIn(text, name, file) {
  const word = new RegExp(`(?<![\\p{L}\\p{N}_$])${name.replace(/[$]/g, '\\$&')}(?![\\p{L}\\p{N}_$])`, 'gu');
  return text.split(/\r\n|\r|\n/).flatMap((line, i) => [...line.matchAll(word)].map(m => ({ file, line: i, character: m.index })));
}

async function placesOf({ server, root }, { files, name, file = null }) {
  const all = Object.keys(files), read = reader(server, files);
  // What the server says about a place, as a path of the project. Other places, such as those of a library, are left out.
  const local = found => [found ?? []].flat().flatMap(l => {
    const uri = l.targetUri ?? l.uri, { line, character } = (l.targetSelectionRange ?? l.range).start;
    if (!uri.startsWith('file:')) return [];
    const inside = path.relative(root, fileURLToPath(uri)).split(path.sep).join('/'), own = Object.hasOwn(files, inside) ? inside : all.find(f => f.toLowerCase() === inside.toLowerCase());
    return own ? [{ file: own, line, character }] : [];
  });
  const at = ({ file: f, line, character }) => ({ textDocument: { uri: uriOf(f) }, position: { line, character } });
  const definitionOf = async p => local(await server.ask('textDocument/definition', at(p)));

  // Only a file that holds the word can define or use it under this name. All of them are opened, because a server knows no file by itself
  // that no setting of the project names.
  const left = [...all].reverse(), holds = new Map();
  // Several at once: a virus scanner makes each single file slow.
  await Promise.all(Array.from({ length: READERS }, async () => { for (let f; (f = left.pop());) { const text = (await fs.promises.readFile(f, 'utf8')).replace(/^\uFEFF/, ''); if (text.includes(name)) holds.set(f, wordsIn(text, name, f)); } }));
  const spots = all.flatMap(f => holds.get(f) ?? []);
  for (const f of new Set(spots.map(s => s.file))) read(f);

  // 1. What is defined under this name. An import is a name too, and leads to its origin.
  const defined = new Map();
  for (const f of new Set(spots.map(s => s.file).filter(f => file === null || f === file))) {
    const named = [], visit = (list, depth) => { for (const s of list ?? []) { if (s.name === name) named.push({ file: f, ...(s.selectionRange ?? s.location.range).start, depth }); visit(s.children, depth + 1); } };
    visit(await server.ask('textDocument/documentSymbol', { textDocument: { uri: uriOf(f) } }), 0);
    for (const { depth, ...place } of named) {
      const [first = place] = await definitionOf(place), known = defined.get(key(first));
      defined.set(key(first), { ...first, depth: Math.min(depth, known?.depth ?? depth) });
    }
  }
  // A file that only uses the name also leads to it.
  if (!defined.size && file !== null) for (const s of spots.filter(x => x.file === file)) for (const d of (await definitionOf(s)).slice(0, 1)) defined.set(key(d), { ...d, depth: 0 });
  // What stands at the outermost place counts first; a variable inside a function often has the same name by chance.
  const top = Math.min(...[...defined.values()].map(d => d.depth)), places = [...defined.values()].sort((a, b) => a.depth - b.depth), chosen = places.filter(d => d.depth === top);
  const line = p => ({ file: p.file, line: p.line + 1 });
  const said = { places: places.map(p => ({ ...line(p), depth: p.depth })), definition: null, users: [] };
  if (!chosen.length || (file === null && chosen.length > 1)) return said;

  // 2. Who uses it. Asked with the declarations, because the lines of an import count as such; only the definition itself is no user.
  const own = new Set(chosen.map(key)), users = new Map();
  for (const d of chosen) for (const u of local(await server.ask('textDocument/references', { ...at(d), context: { includeDeclaration: true } }))) if (!own.has(key(u))) users.set(key(u), u);
  // 3. Some uses are not in that list, although each of them knows its definition. So every other place of the word is asked too.
  const open = await Promise.all(spots.filter(s => !own.has(key(s)) && !users.has(key(s))).map(async s => ({ s, to: (await definitionOf(s)).map(key) })));
  for (let grew = true; grew;) { grew = false; for (const { s, to } of open) if (!users.has(key(s)) && to.some(k => k !== key(s) && (own.has(k) || users.has(k)))) { users.set(key(s), s); grew = true; } }
  const lines = new Map([...users.values()].map(u => [`${u.file}\0${u.line}`, line(u)]));
  return { ...said, definition: line(chosen[0]), users: [...lines.values()].sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line) };
}

async function main(words) {
  const cut = words.lastIndexOf('--'), program = words.slice(0, cut), [what] = words.slice(cut + 1), question = what === '--version' ? {} : JSON.parse(fs.readFileSync(what, 'utf8'));
  // The server answers with the true path of each file. Under another name of the same folder, such as a short one of Windows, every use would be
  // taken for one outside of the project and left out.
  process.chdir(fs.realpathSync.native(process.cwd()));
  const server = connect(program, question.settings ?? null);
  try {
    const session = await open(server);
    if (what === '--version') return `${session.serverInfo?.name} ${session.serverInfo?.version}`;
    return JSON.stringify(await (question.errors ? errorsIn(session, question) : placesOf(session, question)));
  } finally { server.end(); }
}

main(process.argv.slice(2)).then(text => console.log(text), e => { console.error(e.message); process.exitCode = 1; });
