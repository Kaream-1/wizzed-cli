'use strict';
// Recognises the usual licences by their whole text, for parts whose registry names none. A text with one word more or less is not
// recognised: it could be a limit. The sums are made from the texts of SPDX (docs/adr/0011).
const { createHash } = require('crypto');

const SUMS = {
  '35fe0232f1ab7d67ca502b4dcd313ea7a59ff8c3d046e2eedfa634941eda2459': '0BSD',
  '5986cb1ecf504803729605190d29084c6d7974ac8e2eee28b1d54e48abfcd4a1': 'Apache-2.0',
  'f9ac89d87ab2785f97dc07d3ff6450c65210e4f52cf693fa5ff22edc91a07515': 'BSD-2-Clause',
  '22e115c4a4e4189bb31693a4c39af2394ef65a1d594859b9cc711220b55da80b': 'BSD-3-Clause',
  'fe19000359a04a2c7500baa071c388998a04863f3746fc2e4f34824d3f7fb1f6': 'ISC',
  '18e99c94d5c16233961c0f9a3049e29b305b1b09e40f74b8d5c419e6dfc4a992': 'MIT',
  'b59ad31436b35a95a00cff48e84c1f014339f59fac784c1935fc6f7dc34abf70': 'MPL-2.0',
  '166699ac3bcfb475e8a4ac3b57a444ecec743f63b95fa47bc0e5e29550a50c99': 'Unlicense',
};
// Its advice how to use it, whole or only the notice.
const ADVICE = new Set(['0e47b47f6e7b6112e2d8761c9e54cff0e73d3b242c8d06cf90cd400ac0dba680', 'd5ce8476027f2ff2e9e0dab9cc3c7611b17e114a87d63e330ffc2efa0045826e']);

// The line that names an owner. If it also speaks of use or permission, it stays, and the text is then not recognised.
const OWNER = /^\W*(portions )?(copyright\b.*(\(c\)|©|\d{4}|[<[{]?yyyy|<year>)|(\(c\)|©)\s*\d{4})/i, SAYS_MORE = /\b(use[ds]?|using|licen[cs]\w*|permi\w+|may|must|only|not|without|except|commercial\w*|notice)\b/i;
const RIGHTS = /^\W*all rights reserved\W*$/i, TITLE = /^\W*(the )?(mit|isc|bsd|new bsd|modified bsd|simplified bsd|bsd [23]-clause|[23]-clause bsd)( license)?( \(?(mit|isc|bsd|expat)\)?)?\W*$/i;

// Without titles, lines about the owner, marks and line breaks. Names of owners inside the text of the BSD licences become one word.
function bare(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => !(OWNER.test(l) && !SAYS_MORE.test(l)) && !RIGHTS.test(l) && !TITLE.test(l));
  return lines.join(' ').replace(/https?:/gi, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/neither the names? of (?:\w+ ){1,12}?nor the names? of (?:its|their|any|\w+(?: \w+)?) contributors may/, 'neither name may').replace(/provided by (?:\w+ ){1,8}?as is/, 'provided as is').replace(/in no event shall (?:\w+ ){1,8}?be liable/, 'in no event')
    .replace(/the names of its contributors may not be used/, 'neither name may be used').replace(/(^| )(?:[123]|[abc]) (?=redistributions|neither)/g, '$1').replace(/ [abcd] (?=you must (?:give|cause|retain)|if the work includes)/g, ' ');
}
const sum = words => createHash('sha256').update(words).digest('hex');
const sumOf = text => sum(bare(text));

// Words after the end of the Apache licence count, unless they are its own advice.
const END = ' end of terms and conditions';
function nameOf(text) {
  const words = bare(text), end = words.indexOf(END);
  if (end < 0) return SUMS[sum(words)] ?? null;
  const rest = words.slice(end + END.length).trim();
  return !rest || ADVICE.has(sum(rest)) ? SUMS[sum(words.slice(0, end))] ?? null : null;
}

module.exports = { bare, sumOf, nameOf };
