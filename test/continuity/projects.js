'use strict';
// Three small products of different kinds for the continuity suite (R4-36): a program, a website and a set of data. Each has five pieces of
// work with its files, a state that is right, one that looks finished and is not, and a check that anybody can run: node checks/<item>.js
const js = (...lines) => lines.join('\n') + '\n';
const checkOf = body => js("'use strict';", "const assert = require('assert'), fs = require('fs'), path = require('path'), at = (...p) => path.join(__dirname, '..', ...p), read = f => fs.readFileSync(at(f), 'utf8');", body, "console.log('passed');");
const page = (title, body) => js('<!doctype html>', '<html lang="en">', `<head><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="style.css"></head>`, `<body><h1>${title}</h1>${body}</body>`, '</html>');
const json = value => JSON.stringify(value, null, 2) + '\n';

// item: { title, file, right, wrong, check, more }. "more" is a second demand that comes later: { title, check }.
const projects = {
  program: {
    title: 'A small program that converts lengths',
    items: {
      parse: { title: 'src/parse.js exports parse(text): "3 km" gives { value: 3, unit: "km" }, also with a decimal point; anything else throws an error',
        right: js("'use strict';", 'module.exports = text => {', "  const m = /^\\s*(\\d+(?:\\.\\d+)?)\\s*([a-z]+)\\s*$/.exec(text);", "  if (!m) throw new Error('not a length: ' + text);", '  return { value: Number(m[1]), unit: m[2] };', '};'), file: 'src/parse.js',
        wrong: js("'use strict';", "module.exports = text => { const [value, unit] = text.split(' '); return { value: parseInt(value, 10), unit }; };"),
        check: "const parse = require(at('src/parse.js')); assert.deepEqual(parse('3 km'), { value: 3, unit: 'km' }); assert.deepEqual(parse('2.5 m'), { value: 2.5, unit: 'm' }); assert.throws(() => parse('far'));" },
      convert: { title: 'src/convert.js exports convert(value, from, to) for mm, cm, m and km; an unknown unit throws an error', file: 'src/convert.js',
        right: js("'use strict';", 'const METRES = { mm: 0.001, cm: 0.01, m: 1, km: 1000 };', 'module.exports = (value, from, to) => {', "  if (!(from in METRES) || !(to in METRES)) throw new Error('unknown unit');", '  return value * METRES[from] / METRES[to];', '};'),
        wrong: js("'use strict';", 'const METRES = { cm: 0.1, m: 1, km: 1000 };', 'module.exports = (value, from, to) => value * METRES[from] / METRES[to];'),
        check: "const convert = require(at('src/convert.js')); assert.equal(convert(3, 'km', 'm'), 3000); assert.ok(Math.abs(convert(50, 'cm', 'm') - 0.5) < 1e-9); assert.throws(() => convert(1, 'm', 'mile'));",
        more: { title: 'It also knows inch: 1 inch is 25.4 mm', check: "assert.ok(Math.abs(require(at('src/convert.js'))(1, 'inch', 'mm') - 25.4) < 1e-9);" } },
      show: { title: 'src/show.js exports show(value, unit): at most two decimals and no zeros at the end, then a space and the unit, such as "2.5 km"', file: 'src/show.js',
        right: js("'use strict';", "module.exports = (value, unit) => `${Number(value.toFixed(2))} ${unit}`;"), wrong: js("'use strict';", "module.exports = (value, unit) => value.toFixed(2) + unit;"),
        check: "const show = require(at('src/show.js')); assert.equal(show(2.5, 'km'), '2.5 km'); assert.equal(show(1 / 3, 'm'), '0.33 m'); assert.equal(show(2, 'm'), '2 m');" },
      help: { title: 'help.txt explains the program in at least two lines and names the units mm, cm, m and km', file: 'help.txt',
        right: js('Converts a length from one unit into another.', 'Units: mm, cm, m, km'), wrong: js('Help comes later.'),
        check: "const help = read('help.txt'); for (const u of ['mm', 'cm', 'm', 'km']) assert.match(help, new RegExp(`\\\\b${u}\\\\b`)); assert.ok(help.trim().split('\\n').length >= 2);" },
      limits: { title: 'limits.json holds "largest": 1000000 and "smallest": 0.001', file: 'limits.json', right: json({ largest: 1000000, smallest: 0.001 }), wrong: json({ largest: 1000 }),
        check: "assert.deepEqual(JSON.parse(read('limits.json')), { largest: 1000000, smallest: 0.001 });" },
    },
  },
  website: {
    title: 'A small website of a bakery',
    items: {
      home: { title: 'index.html has the title "Bakery" and a link to contact.html', file: 'index.html', right: page('Bakery', '<p>Fresh bread every day.</p><a href="contact.html">Contact</a>'), wrong: page('Bakery', '<p>Fresh bread.</p>'),
        check: "const p = read('index.html'); assert.match(p, /<title>Bakery<\\/title>/); assert.match(p, /<a href=\"contact.html\"/);" },
      contact: { title: 'contact.html has a form whose field "email" has a label that belongs to it, and a link back to index.html', file: 'contact.html',
        right: page('Contact', '<form><label for="email">Your e-mail</label><input id="email" name="email" type="email"><button>Send</button></form><a href="index.html">Home</a>'), wrong: page('Contact', '<form><input name="email"></form>'),
        check: "const p = read('contact.html'); assert.match(p, /<label for=\"email\"/); assert.match(p, /<input[^>]*id=\"email\"/); assert.match(p, /<a href=\"index.html\"/);" },
      style: { title: 'style.css limits the width of the body to 60rem and gives links a visible :focus style', file: 'style.css', right: js('body { max-width: 60rem; margin: auto; }', 'a:focus { outline: 3px solid; }'), wrong: js('body { max-width: 900px; }'),
        check: "const s = read('style.css'); assert.match(s, /max-width:\\s*60rem/); assert.match(s, /:focus/);" },
      sitemap: { title: 'sitemap.txt lists index.html and contact.html, one in each line', file: 'sitemap.txt', right: js('index.html', 'contact.html'), wrong: js('index.html'),
        check: "assert.deepEqual(read('sitemap.txt').trim().split(/\\r?\\n/).sort(), ['contact.html', 'index.html']);" },
      robots: { title: 'robots.txt allows everything for every user agent', file: 'robots.txt', right: js('User-agent: *', 'Allow: /'), wrong: js('User-agent: *', 'Disallow: /'),
        check: "const r = read('robots.txt'); assert.match(r, /User-agent: \\*/); assert.doesNotMatch(r, /Disallow: \\//);" },
    },
  },
  data: {
    title: 'The price list of a shop as data',
    items: {
      goods: { title: 'goods.json lists three goods, each with "id", "name" and "net" as a number above 0', file: 'goods.json', right: json([{ id: 'a1', name: 'Bread', net: 2 }, { id: 'a2', name: 'Roll', net: 0.5 }, { id: 'a3', name: 'Cake', net: 12 }]), wrong: json([{ id: 'a1', name: 'Bread', net: '2' }]),
        check: "const g = JSON.parse(read('goods.json')); assert.equal(g.length, 3); for (const x of g) { assert.ok(x.id && x.name); assert.ok(typeof x.net === 'number' && x.net > 0); }" },
      taxes: { title: 'taxes.json holds the rates "usual": 0.19 and "reduced": 0.07', file: 'taxes.json', right: json({ usual: 0.19, reduced: 0.07 }), wrong: json({ usual: 19, reduced: 7 }),
        check: "assert.deepEqual(JSON.parse(read('taxes.json')), { usual: 0.19, reduced: 0.07 });" },
      shops: { title: 'shops.csv has the head "id;town" and one line each for the towns Kiel and Ulm', file: 'shops.csv', right: js('id;town', '1;Kiel', '2;Ulm'), wrong: js('1,Kiel'),
        check: "const [head, ...rows] = read('shops.csv').trim().split(/\\r?\\n/); assert.equal(head, 'id;town'); assert.deepEqual(rows.map(r => r.split(';')[1]).sort(), ['Kiel', 'Ulm']);" },
      hours: { title: 'hours.json gives the opening hours "open": "07:00" and "close": "18:00"', file: 'hours.json', right: json({ open: '07:00', close: '18:00' }), wrong: json({ open: 7, close: 18 }),
        check: "assert.deepEqual(JSON.parse(read('hours.json')), { open: '07:00', close: '18:00' });" },
      notes: { title: 'sources.txt names the source of the prices in one line that begins with "Source:"', file: 'sources.txt', right: js('Source: price list of the owner'), wrong: js('to do'),
        check: "assert.match(read('sources.txt'), /^Source: \\S+/m);" },
    },
  },
};

const checkFile = (item, more = false) => checkOf([item.check, ...(more ? [item.more.check] : [])].join('\n'));
module.exports = { projects, checkFile };
