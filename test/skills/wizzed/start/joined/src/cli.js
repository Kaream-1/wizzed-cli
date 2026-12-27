'use strict';
const fs = require('fs');
const { read, weeks } = require('./weeks.js');

const [file, option, number] = process.argv.slice(2);
const all = Object.entries(weeks(read(fs.readFileSync(file, 'utf8')))).sort();
for (const [monday, hours] of option === '--week' ? all.slice(number - 1, number) : all) console.log(`${monday}  ${hours}`);
