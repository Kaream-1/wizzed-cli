'use strict';
const WIDTH = 30;

// A text in lines of at most WIDTH characters, broken at spaces. A single longer word is cut.
function linesOf(text) {
  const lines = [];
  let line = '';
  for (let word of text.trim().split(/\s+/)) {
    while (word.length > WIDTH) { if (line) { lines.push(line); line = ''; } lines.push(word.slice(0, WIDTH)); word = word.slice(WIDTH); }
    if (!word) continue;
    if (line && line.length + 1 + word.length > WIDTH) { lines.push(line); line = ''; }
    line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

function label(address) {
  for (const field of ['name', 'street', 'town']) if (typeof address[field] !== 'string' || !address[field].trim()) throw new Error(`An address has no ${field}: ${JSON.stringify(address)}`);
  const texts = [address.name, address.street, address.town, ...(address.country ? [address.country.toUpperCase()] : [])];
  const edge = `+${'-'.repeat(WIDTH + 2)}+`;
  return [edge, ...texts.flatMap(linesOf).map(l => `| ${l.padEnd(WIDTH)} |`), edge].join('\n');
}

module.exports = { label, linesOf };
