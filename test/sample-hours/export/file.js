'use strict';
// Writes the report of a month as a table that every office program opens.
const fs = require('fs'), path = require('path');
const FOLDER = 'reports';
module.exports = { FOLDER, write(folder, month, rows) {
  fs.mkdirSync(path.join(folder, FOLDER), { recursive: true });
  fs.writeFileSync(path.join(folder, FOLDER, `${month}.csv`), ['name;day;hours', ...rows.map(r => `${r.name};${r.day};${r.hours}`)].join('\n') + '\n');
} };
