#!/usr/bin/env node
'use strict';
const fs = require('fs');
const { offer } = require('./offer.js');

function main([command, file]) {
  if (command !== 'offer' || !file) throw new Error('Use: prices offer <file>');
  return JSON.parse(fs.readFileSync(file, 'utf8')).map(order => `${order.count} x ${order.article}: ${(offer(order).all / 100).toFixed(2)}`).join('\n');
}

try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exitCode = 1; }
