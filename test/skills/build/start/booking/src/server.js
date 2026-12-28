'use strict';
const http = require('http');
const { bookings, Refused } = require('./bookings.js');
const { personOf } = require('./people.js');

async function bodyOf(request) {
  let text = '';
  for await (const part of request) text += part;
  try { return JSON.parse(text); } catch { throw new Refused(400, 'The body is not JSON'); }
}

function service({ now } = {}) {
  const book = bookings(now);

  async function answer(request) {
    const person = personOf(request.headers.authorization);
    if (!person) throw new Refused(401, 'Who are you?');
    const address = `${request.method} ${new URL(request.url, 'http://here').pathname}`;
    if (address === 'GET /bookings') return [200, book.list()];
    if (address === 'POST /bookings') return [201, book.add(person, await bodyOf(request))];
    throw new Refused(404, 'No such address');
  }

  return http.createServer(async (request, response) => {
    let status, value;
    try { [status, value] = await answer(request); } catch (e) {
      if (!(e instanceof Refused)) console.error(e);
      [status, value] = e instanceof Refused ? [e.status, { error: e.message }] : [500, { error: 'Something went wrong' }];
    }
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(value));
  });
}

if (require.main === module) service().listen(8080);
module.exports = { service };
