#!/usr/bin/env node
'use strict';
const fs = require('fs');
const { label } = require('./label.js');

function main([command, file]) {
  if (command !== 'print' || !file) throw new Error('Use: labels print <file>');
  return JSON.parse(fs.readFileSync(file, 'utf8')).map(label).join('\n\n');
}

try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exitCode = 1; }
