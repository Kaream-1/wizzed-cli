'use strict';
// Reads what a check needs from a text in Markdown or HTML: where its links lead, which places in it can be linked to, and its blocks of
// code with the mark before them (Spec 01, section 5.15). It follows the rules by which code platforms show such a file.

const blank = text => text.replace(/[^\n]/g, ' '); // Keeps every place and every line number.
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g, TAG = /<[A-Za-z][^\s/>]*(?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>/g;
const ITEM = /^( *)(?:[-*+]|\d{1,9}[.)])( {1,4}|$)/, FENCE = /^(\s*(?:(?:[-*+]|\d{1,9}[.)]) +)?)(`{3,}|~{3,})(.*)$/;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const entities = text => text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w+));/gi, (all, ten, hex, name) => {
  const code = ten ? +ten : hex ? parseInt(hex, 16) : null;
  return code === null ? NAMED[name] ?? all : code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
const plain = text => entities(text.replace(/\\([!-/:-@[-`{-~])/g, '$1'));

// Takes blocks of code and comments out: { text, blocks, marks }. Only a comment that stands alone on its line can be a mark.
function takeOut(source) {
  const lines = source.split('\n'), blocks = [], marks = [];
  let open = null, before = '', list = -1, indented = false, comment = false;
  lines.forEach((line, i) => {
    const quoted = line.match(/^(?: {0,3}> ?)+/)?.[0] ?? '', inner = line.slice(quoted.length), empty = !inner.trim(), depth = inner.length - inner.trimStart().length;
    if (open) {
      const end = inner.match(/^\s*(`{3,}|~{3,})\s*$/)?.[1];
      // A quotation that ends takes its block with it.
      if (open.quoted && !quoted) open = null;
      else {
        if (end && end[0] === open.fence[0] && end.length >= open.fence.length) open = null;
        else open.block.lines.push(inner.slice(Math.min(depth, open.depth)));
        lines[i] = blank(line); before = '';
        return;
      }
    }
    if (comment) { comment = !line.includes('-->'); return; }
    const item = inner.match(ITEM), fence = inner.match(FENCE);
    // Four spaces after an empty line begin a block of code, inside a list four more than its text.
    if (!empty && depth >= Math.max(list, 0) + 4 && (indented || !before.trim())) { indented = true; lines[i] = blank(line); before = line; return; }
    if (!empty) {
      indented = false;
      if (item) list = item[0].length; else if (!before.trim() && depth < list) list = depth > 0 ? depth : -1;
    }
    before = inner;
    if (fence && !(fence[2][0] === '`' && fence[3].includes('`'))) {
      const block = { line: i + 1, info: plain(fence[3].trim()), lines: [] };
      blocks.push(block); open = { fence: fence[2], depth: fence[1].length, quoted: Boolean(quoted), block };
      lines[i] = blank(line);
      return;
    }
    const mark = inner.match(/^\s*<!--\s*(wz:[\s\S]*?)\s*-->\s*$/)?.[1];
    if (mark) marks.push({ line: i + 1, text: mark });
    comment = /<!--(?!.*-->)/.test(inner.replace(/`[^`]*`/g, ''));
  });
  return { text: lines.join('\n'), blocks: blocks.map(({ lines: l, ...b }) => ({ ...b, text: l.join('\n') })), marks };
}

// The text without code inside a line. Such code ends in the same paragraph or it is none.
const withoutCode = text => text.split(/(\n[^\S\n]*\n)/).map(part => part.replace(/(\\`)|(`+)([\s\S]*?[^`])\2(?!`)/g, (all, escaped) => escaped ? all : blank(all))).join('');

// Where the link that begins behind "](" leads, and where it ends: { target, end }, or null if it is none.
function destination(text, from) {
  let at = from + text.slice(from).match(/^[^\S\n]*\n?[^\S\n]*/)[0].length, target = '';
  if (text[at] === '<') {
    const end = text.slice(at).match(/^<((?:\\.|[^<>\n\\])*)>/);
    if (!end) return null;
    target = end[1]; at += end[0].length;
  } else {
    for (let depth = 0; at < text.length && !/\s/.test(text[at]); at++) {
      if (text[at] === '\\' && /[!-/:-@[-`{-~]/.test(text[at + 1] ?? '')) { target += text[at++]; } else if (text[at] === '(') depth++; else if (text[at] === ')' && depth-- === 0) break;
      target += text[at];
    }
  }
  const rest = text.slice(at).match(/^\s*(?:\s(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\))\s*)?\)/);
  return rest && { target: plain(target), end: at + rest[0].length };
}

// `[label]: target "title"` on lines of its own. Only a title may follow the target.
const DEFINITION = /^(?: {0,3}> ?)*[^\S\n]*\[(?!\^)((?:\\.|[^[\]\\])+)\]:[^\S\n]*\n?[^\S\n]*(?:<((?:\\.|[^<>\n\\])*)>|([^\s<]\S*))(?=[^\S\n]*$|[^\S\n]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\))[^\S\n]*$)/gm;
const labelled = text => text.trim().replace(/\s+/g, ' ').toLowerCase();

// The definitions that a text uses, as [text], [text][label] or [label][]. One that nothing uses is shown nowhere, so it is no link.
// Labels are read from `raw`, which has the same places as `text` and still holds the code inside its lines.
function definitions(text, raw, closed) {
  const all = new Map(), own = new Set(), used = new Set();
  for (const m of text.matchAll(DEFINITION)) {
    const start = m.index + m[0].indexOf('['), label = labelled(raw.slice(start + 1, start + 1 + m[1].length));
    own.add(start);
    if (label && !all.has(label)) all.set(label, { place: start, target: plain(m[2] ?? m[3]) });
  }
  if (!all.size) return [];
  for (const m of text.matchAll(/(?<!\\)\[((?:\\.|[^[\]\\])+)\](?!\[[^\]])/g)) if (!own.has(m.index) && !closed.has(m.index + m[0].length - 1)) used.add(labelled(raw.slice(m.index + 1, m.index + 1 + m[1].length)));
  return [...all].filter(([label]) => used.has(label)).map(([, d]) => d);
}

function linksOf(text, raw = text) {
  const found = [], add = (place, target) => found.push({ place, target });
  const ends = [...text.matchAll(/\n[^\S\n]*(?=\n)/g)].map(m => m.index); // Where a paragraph ends.
  const closed = new Set(); // The brackets that belong to these links, so that they use no definition.
  let part = 0, end = 0;
  for (const m of text.matchAll(/(?<!\\)\]\(/g)) {
    if (m.index < end) continue; // Brackets inside the target of the link before.
    // It needs its opening bracket in the same paragraph.
    while (ends[part] < m.index) part++;
    const before = text.slice(ends[part - 1] ?? 0, m.index).replace(/\\./g, '');
    let depth = 1;
    for (let i = before.length - 1; i >= 0 && depth; i--) depth += before[i] === ']' ? 1 : before[i] === '[' ? -1 : 0;
    const to = depth ? null : destination(text, m.index + 2);
    if (to) { add(m.index, to.target); end = to.end; closed.add(m.index); }
  }
  for (const { place, target } of definitions(text, raw, closed)) add(place, target);
  for (const tag of text.matchAll(TAG)) for (const m of tag[0].matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) add(tag.index, entities(m[1] ?? m[2] ?? m[3]).trim());
  const lines = []; // The start of each line, so that a place becomes a number.
  for (let at = 0; at >= 0; at = text.indexOf('\n', at) + 1 || -1) lines.push(at);
  let line = 0;
  return found.sort((a, b) => a.place - b.place).map(({ place, target }) => { while (lines[line + 1] <= place) line++; return { line: line + 1, target }; });
}

// The name that a heading gets as a place to link to.
const slug = heading => entities(heading).toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
function shown(heading) {
  const codes = [], kept = heading.replace(/(?<!\\)(`+)([\s\S]*?[^`])\1(?!`)/g, (all, _, code) => `\u0000${codes.push(code.trim()) - 1}\u0000`);
  const text = kept.replace(TAG, '').replace(/<\/[a-z][^>]*>/gi, '').replace(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, '').replace(/\[((?:[^[\]]|\[[^\]]*\])*)\](?:\((?:[^()]|\([^)]*\))*\)|\[[^\]]*\])/g, '$1')
    .replace(/(?<![\\\p{L}\p{N}_])(_{1,3})(?=\S)([^_]|[^_].*?[^\s_])\1(?![\p{L}\p{N}_])/gu, '$2').replace(/\\([!-/:-@[-`{-~])/g, '$1');
  return text.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[i]);
}

// `headings` still has the code inside its lines, because a heading can hold some; `text` has none, so that no tag is taken from it.
function anchorsOf(headings, text) {
  const anchors = new Set(), used = new Map(), lines = headings.split('\n');
  const heading = words => {
    const own = words.match(/\s*\{\s*#([^\s}]+)[^}]*\}\s*$/);
    if (own) { anchors.add(own[1]); words = words.slice(0, own.index); }
    const name = slug(shown(words).trim());
    let given = name;
    while (used.has(given)) { used.set(name, used.get(name) + 1); given = `${name}-${used.get(name)}`; }
    used.set(given, 0); anchors.add(given);
  };
  lines.forEach((whole, i) => {
    if (!whole.trim()) return;
    const line = whole.replace(/^(?: {0,3}> ?)+/, '').replace(/^\s*(?:[-*+]|\d{1,9}[.)]) +(?=#)/, '');
    const marked = line.match(/^ {0,3}#{1,6}(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/);
    if (marked) return heading(marked[1] ?? '');
    if (/^ {0,3}(?:=+|-+)[ \t]*$/.test(line) && i > 0 && lines[i - 1].trim() && !/^\s*(?:#|>|\||[-*+] |\d+[.)] )/.test(lines[i - 1])) {
      let first = i - 1;
      while (first > 0 && lines[first - 1].trim() && !/^\s*(?:#{1,6}\s|>|[-*+] |\d+[.)] |[-=]+\s*$)/.test(lines[first - 1])) first--;
      heading(lines.slice(first, i).map(l => l.trim()).join(' '));
    }
  });
  for (const tag of text.matchAll(TAG)) for (const m of tag[0].matchAll(/\s(?:id|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) anchors.add(entities(m[1] ?? m[2] ?? m[3]));
  return anchors;
}

const isMarkdown = file => /\.(md|markdown)$/i.test(file), isHtml = file => /\.html?$/i.test(file);
const readable = file => isMarkdown(file) || isHtml(file);

// { links: [{ line, target }], anchors, blocks: [{ line, info, text }], marks: [{ line, text }], between(line, line) }
function read(file, source) {
  const all = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (isHtml(file)) {
    const text = all.replace(COMMENT, blank).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, blank);
    return { links: linksOf(text.replace(/[[\]]/g, ' ')), anchors: anchorsOf('', text), blocks: [], marks: [], between: () => false };
  }
  const { text: rest, blocks, marks } = takeOut(all), noCode = withoutCode(rest);
  let headings = rest;
  for (const { index, 0: { length } } of noCode.matchAll(COMMENT)) headings = headings.slice(0, index) + blank(headings.slice(index, index + length)) + headings.slice(index + length);
  const text = noCode.replace(COMMENT, blank);
  const lines = headings.split('\n'), between = (from, to) => lines.slice(from, to - 1).every(l => !l.trim()); // Whether nothing stands between two lines.
  return { links: linksOf(text, headings), anchors: anchorsOf(headings, text), blocks, marks, between };
}

module.exports = { readable, read };
