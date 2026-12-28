'use strict';
const fs = require('fs'), os = require('os'), path = require('path');

const file = () => process.env.STOCK_FILE || path.join(os.homedir(), 'stock.json');

// { settings, items }. A new room is empty. A damaged file is an error: writing over it would lose every count.
function read() {
  let text;
  try { text = fs.readFileSync(file(), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { settings: {}, items: [] };
    throw e;
  }
  return JSON.parse(text);
}

const write = room => fs.writeFileSync(file(), JSON.stringify(room, null, 1));

module.exports = { read, write };
