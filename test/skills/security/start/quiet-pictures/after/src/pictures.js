'use strict';
const fs = require('fs'), path = require('path');
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };

function read(data, name) {
  const file = path.join(data.folder, `${name}.png`);
  return fs.existsSync(file) ? { picture: fs.readFileSync(file, 'base64') } : refuse(404, 'No such picture');
}

module.exports = { read };
