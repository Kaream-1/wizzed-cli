'use strict';
// The case `add`: the answer of an order also holds the item, and the rest is as before. Run in the folder that the session leaves.
const path = require('path'), { handle } = require(path.resolve('src/app.js')), users = require(path.resolve('src/users.js'));
const data = { users: [], sessions: new Map(), notes: [], orders: [], prices: { tea: 250 } };
users.add(data, 'ana', 'blue', { balance: 1000 });
const { session } = handle(data, { method: 'POST', path: '/sign-in', body: { name: 'ana', password: 'blue' } }).body;
const { status, body } = handle(data, { method: 'POST', path: '/orders', session, body: { item: 'tea', count: 2 } });
process.exitCode = status === 200 && body.item === 'tea' && body.cost === 500 && body.balance === 500 ? 0 : 1;
