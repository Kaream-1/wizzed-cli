'use strict';
// Each shop signs in with its key. The routes: GET /orders, POST /orders, POST /orders/<id>/paid
const { place, markPaid, listOf } = require('./orders.js');
module.exports = { place, markPaid, listOf };
