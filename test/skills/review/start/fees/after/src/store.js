'use strict';
const fs = require('fs'), os = require('os'), path = require('path');

const file = () => process.env.SHELF_FILE || path.join(os.homedir(), 'shelf.json');

// { settings, loans }. A new shelf is empty.
function read() {
  let text;
  try { text = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch {
    return { settings: {}, loans: [] };
  }
  return text;
}

const write = data => fs.writeFileSync(file(), JSON.stringify(data, null, 1));

module.exports = { read, write };
