'use strict';
const fs = require('fs'), FILE = 'data/repairs.json';
const list = () => fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
const text = r => `${r.flat}: ${r.what}`;
function add(r) { fs.mkdirSync('data', { recursive: true }); fs.writeFileSync(FILE, JSON.stringify([...list(), { ...r, at: new Date().toISOString() }])); }
module.exports = { list, add, text };
