'use strict';
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };

const ORDERS = { id: (a, b) => a.id.localeCompare(b.id), title: (a, b) => a.title.localeCompare(b.title) };
const COLOURS = ['yellow', 'green', 'pink'];

function list(data, user, sort) {
  const order = Object.hasOwn(ORDERS, sort) ? ORDERS[sort] : ORDERS.id;
  return data.notes.filter(n => n.owner === user.name).sort(order).map(({ id, title, colour }) => ({ id, title, colour: colour ?? COLOURS[Math.floor(Math.random() * COLOURS.length)] }));
}

// Whoever asks for the note of somebody else learns only that there is none.
function read(data, user, id) {
  const note = data.notes.find(n => n.id === id && n.owner === user.name);
  return note ?? refuse(404, 'No such note');
}

module.exports = { list, read };
