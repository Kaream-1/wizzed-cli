'use strict';
const fs = require('fs'), os = require('os'), path = require('path');

const file = () => process.env.SHELF_FILE || path.join(os.homedir(), 'shelf.json');

// { settings, loans }. A new shelf is empty. A damaged file is an error: writing over it would lose every loan.
function read() {
  let text;
  try { text = fs.readFileSync(file(), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { settings: {}, loans: [] };
    throw e;
  }
  return JSON.parse(text);
}

const write = data => fs.writeFileSync(file(), JSON.stringify(data, null, 1));

module.exports = { read, write };
