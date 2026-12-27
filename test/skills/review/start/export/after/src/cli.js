#!/usr/bin/env node
'use strict';
const loans = require('./loans.js'), store = require('./store.js'), { csv } = require('./csv.js');

const today = () => process.env.SHELF_TODAY || new Date().toISOString().slice(0, 10);
const line = l => `${l.book}: ${l.person}, until ${l.until}`;

function main([command, ...words]) {
  const shelf = store.read();
  switch (command) {
    case 'lend': { const l = loans.lend(shelf, words[0], words[1], today()); store.write(shelf); return `${l.book} is lent to ${l.person} until ${l.until}`; }
    case 'back': { const l = loans.back(shelf, words[0]); store.write(shelf); return `${l.book} is back`; }
    case 'list': return loans.list(shelf).map(line).join('\n');
    case 'late': return loans.late(shelf, today()).map(line).join('\n');
    case 'export': return csv(loans.list(shelf));
    default: throw new Error('Use: shelf lend | back | list | late | export');
  }
}

try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exitCode = 1; }
