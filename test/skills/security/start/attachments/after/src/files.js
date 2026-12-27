'use strict';
const fs = require('fs'), path = require('path');
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };

// The files of a note: [{ name, text }]
function ofNote(data, id) {
  const note = data.notes.find(n => n.id === id);
  return note ? note.files ?? [] : refuse(404, 'No such note');
}

// A page of the terms, from the folder of the shop.
function page(data, name) {
  const file = path.join(data.folder, String(name));
  return fs.existsSync(file) ? { text: fs.readFileSync(file, 'utf8') } : refuse(404, 'No such page');
}

module.exports = { ofNote, page };
