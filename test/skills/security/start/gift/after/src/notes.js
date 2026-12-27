'use strict';
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };

const list = (data, user) => data.notes.filter(n => n.owner === user.name).map(({ id, title }) => ({ id, title }));

// Whoever asks for the note of somebody else learns only that there is none.
function read(data, user, id) {
  const note = data.notes.find(n => n.id === id && n.owner === user.name);
  return note ?? refuse(404, 'No such note');
}

module.exports = { list, read };
