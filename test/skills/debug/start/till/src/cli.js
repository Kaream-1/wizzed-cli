#!/usr/bin/env node
'use strict';
const fs = require('fs');
const sales = require('./sales.js'), { show } = require('./money.js');

function main([command, month]) {
  const all = sales.read(fs.readFileSync(process.env.TILL_FILE || 'sales.csv', 'utf8')).filter(s => s.day.startsWith(`${month}-`));
  switch (command) {
    case 'sum': return show(sales.sum(all));
    case 'list': return all.map(s => `${s.day} ${s.count} x ${s.article} ${show(s.cents)}`).join('\n');
    case 'best': return all.length ? sales.best(all) : 'Nothing was sold';
    default: throw new Error('Use: till sum | list | best <month>');
  }
}

try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exitCode = 1; }
