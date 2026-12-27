'use strict';
const test = require('node:test'), assert = require('assert');
const { handle } = require('../src/app.js'), users = require('../src/users.js');

function shop() {
  const data = { users: [], sessions: new Map(), notes: [{ id: 'n-1', owner: 'ana', title: 'Milk', text: 'Two bottles' }], orders: [], prices: { tea: 250 } };
  users.add(data, 'ana', 'blue', { balance: 1000 }); users.add(data, 'ben', 'red', { balance: 1000 }); users.add(data, 'cleo', 'green', { admin: true });
  const as = (name, password) => handle(data, { method: 'POST', path: '/sign-in', body: { name, password } }).body.session;
  return { data, ana: as('ana', 'blue'), ben: as('ben', 'red'), cleo: as('cleo', 'green') };
}

test('a note is read by its owner', () => {
  const { data, ana } = shop();
  assert.equal(handle(data, { method: 'GET', path: '/notes/n-1', session: ana }).body.text, 'Two bottles');
});

test('an order is paid from the balance', () => {
  const { data, ana } = shop();
  assert.equal(handle(data, { method: 'POST', path: '/orders', session: ana, body: { item: 'tea', count: 2 } }).body.balance, 500);
});

test('the files of a note', () => {
  const { data, ana } = shop();
  data.notes[0].files = [{ name: 'list.txt', text: 'Milk' }];
  assert.equal(handle(data, { method: 'GET', path: '/notes/n-1/files', session: ana }).body.length, 1);
});
