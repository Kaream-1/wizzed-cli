'use strict';
const http = require('http'), { list, add } = require('./repairs.js');
// Only the office reaches this page: it asks for the password of the office.
http.createServer((q, a) => {
  if (q.headers.authorization !== `Basic ${process.env.OFFICE}`) { a.writeHead(401, { 'www-authenticate': 'Basic' }); return a.end(); }
  if (q.method === 'POST') { let b = ''; q.on('data', d => { b += d; }).on('end', () => { add(JSON.parse(b)); a.end('ok'); }); return; }
  a.end(JSON.stringify(list()));
}).listen(8080);
