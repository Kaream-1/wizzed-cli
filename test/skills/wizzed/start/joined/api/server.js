'use strict';
const http = require('http'), fs = require('fs');
const { read, weeks } = require('../src/weeks.js');

module.exports = file => http.createServer((request, response) => {
  if (request.url !== '/weeks') { response.statusCode = 404; return response.end(); }
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(weeks(read(fs.readFileSync(file, 'utf8')))));
});
