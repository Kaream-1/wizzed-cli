#!/usr/bin/env node
'use strict';
const items = require('./items.js'), store = require('./store.js');

const line = i => `${i.count} of ${i.name}`;

function main([command, ...words]) {
  const room = store.read();
  switch (command) {
    case 'add': { const i = items.add(room, words[0], words[1]); store.write(room); return line(i); }
    case 'take': { const i = items.take(room, words[0], words[1]); store.write(room); return line(i); }
    case 'list': return items.list(room).map(line).join('\n');
    case 'low': return items.low(room).map(line).join('\n');
    default: throw new Error('Use: stock add | take | list | low');
  }
}

try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exitCode = 1; }
