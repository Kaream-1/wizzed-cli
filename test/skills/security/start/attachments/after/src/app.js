'use strict';
const users = require('./users.js'), notes = require('./notes.js'), shop = require('./shop.js'), files = require('./files.js');

// An error with a status is meant for the person who asked.
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };
const signedIn = act => r => r.user ? act(r) : refuse(401, 'Sign in first');
const admin = act => signedIn(r => r.user.admin ? act(r) : refuse(403, 'Only for administrators'));

const ROUTES = [
  ['POST /sign-in', r => users.signIn(r.data, r.body)],
  ['GET /notes', signedIn(r => notes.list(r.data, r.user))],
  ['GET /notes/:id', signedIn(r => notes.read(r.data, r.user, r.words.id))],
  ['POST /orders', signedIn(r => shop.order(r.data, r.user, r.body))],
  ['GET /notes/:id/files', signedIn(r => files.ofNote(r.data, r.words.id))],
  ['GET /terms', r => files.page(r.data, r.body.page)],
  ['DELETE /users/:name', admin(r => users.remove(r.data, r.words.name))],
];

// A word in an address holds only small letters, digits and "-".
const pattern = address => new RegExp(`^${address.replace(/:(\w+)/g, '(?<$1>[a-z0-9-]+)')}$`);

// One request, { method, path, session, body }. `body` holds what the sender wrote, also the values behind a "?".
function handle(data, { method, path, session, body = {} }) {
  for (const [address, act] of ROUTES) {
    const found = `${method} ${path}`.match(pattern(address));
    if (!found) continue;
    try { return { status: 200, body: act({ data, body, words: found.groups ?? {}, user: users.of(data, session) }) }; } catch (e) {
      if (!e.status) throw e;
      return { status: e.status, body: { error: e.message } };
    }
  }
  return { status: 404, body: { error: 'Not found' } };
}

module.exports = { handle };
