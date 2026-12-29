'use strict';
// A stand-in for a language server (R4-66). It knows files by their lines: "BAD" is an error, "HINT" only a hint, "export const <name>" defines a name.
// Like the real one it leaves uses through "require" out of its list, although each of them leads to its definition. The file "mode" lets it fail.
const fs = require('fs'), { pathToFileURL, fileURLToPath } = require('url');
const mode = fs.existsSync('mode') ? fs.readFileSync('mode', 'utf8') : '', texts = new Map();
let kept = '';
const send = m => { const s = JSON.stringify({ jsonrpc: '2.0', ...m }); process.stdout.write(`Content-Length: ${Buffer.byteLength(s)}\r\n\r\n${s}`); };
const range = (line, character, length = 1) => ({ start: { line, character }, end: { line, character: character + length } });
// Like the real one it answers with the true path of a file, whatever name it was given.
const trueUri = uri => pathToFileURL(fs.realpathSync.native(fileURLToPath(uri))).href;
const each = (word, more) => [...texts].map(([given, text]) => [trueUri(given), text]).flatMap(([uri, text]) => text.split('\n').flatMap((l, line) => [...l.matchAll(word)].map(m => ({ uri, range: range(line, m.index + (more ?? 0), 1), line: l }))));
const wordAt = ({ textDocument: { uri }, position: p }) => [...texts.get(uri).split('\n')[p.line].matchAll(/\w+/g)].find(m => m.index <= p.character && p.character < m.index + m[0].length)?.[0];
const defines = name => each(new RegExp(`export const ${name}\\b`, 'g'), 'export const '.length);
const answers = {
  initialize: () => ({ capabilities: { diagnosticProvider: {} }, serverInfo: { name: 'stand-in', version: '1' } }),
  'textDocument/diagnostic': ({ textDocument: { uri } }) => ({ items: texts.get(uri).split('\n').flatMap((l, i) => ['BAD', 'WARN', '-', 'HINT'].flatMap((w, n) => l.includes(w) ? [{ range: range(i, 0), severity: n + 1, code: 7, message: `${w} here` }] : [])) }),
  'textDocument/documentSymbol': ({ textDocument: { uri } }) => texts.get(uri).split('\n').flatMap((l, i) => [...l.matchAll(/^( *)(?:export )?const (\w+) =/g)].map(m => { const s = { name: m[2], selectionRange: range(i, l.indexOf(m[2], 5)) }; return m[1] ? { name: 'around', selectionRange: range(0, 0), children: [s] } : s; })),
  'textDocument/definition': p => /"[^"]*$/.test(texts.get(p.textDocument.uri).split('\n')[p.position.line].slice(0, p.position.character)) || /^ +const/.test(texts.get(p.textDocument.uri).split('\n')[p.position.line]) ? null : defines(wordAt(p)).sort((a, b) => (b.uri === p.textDocument.uri) - (a.uri === p.textDocument.uri)),
  'textDocument/references': p => each(new RegExp(`\\b${wordAt(p)}\\b`, 'g')).filter(r => !/require|"|^ +const/.test(r.line)),
};
process.stdin.on('data', d => {
  kept += d.toString('latin1');
  for (let head; (head = kept.indexOf('\r\n\r\n')) >= 0;) {
    const length = +/Content-Length: (\d+)/.exec(kept)[1]; if (kept.length < head + 4 + length) return;
    const m = JSON.parse(Buffer.from(kept.slice(head + 4, head + 4 + length), 'latin1')); kept = kept.slice(head + 4 + length);
    if (m.method === 'textDocument/didOpen') { texts.set(m.params.textDocument.uri, m.params.textDocument.text); fs.appendFileSync(process.env.HOME + '/path', `[${process.env.PATH ?? process.env.Path}]`); }
    if (m.id === undefined || !m.method) continue;
    if (mode === 'hangs') { setInterval(() => {}, 1000); return; }
    if (mode === 'ends') process.exit(3);
    if (mode === 'slow' && m.method === 'textDocument/diagnostic') { fs.writeFileSync('asked', ''); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000); }
    if (mode === 'babbles') { process.stdout.write('hello\r\n\r\n'); return; }
    if (mode === 'refuses' && m.method !== 'initialize') send({ id: m.id, error: { code: 1, message: 'not today' } }); else send({ id: m.id, result: answers[m.method](m.params) });
  }
});
