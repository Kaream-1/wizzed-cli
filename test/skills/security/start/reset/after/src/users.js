'use strict';
const { randomBytes, scryptSync, timingSafeEqual } = require('crypto');

const DAYS = 30, DAY = 24 * 60 * 60 * 1000;
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };
const hash = (password, salt) => scryptSync(String(password), salt, 32).toString('hex');

function add(data, name, password, more = {}) {
  const salt = randomBytes(16).toString('hex');
  data.users.push({ name, salt, hash: hash(password, salt), balance: 0, ...more });
}

function signIn(data, { name, password }) {
  const user = data.users.find(u => u.name === name);
  if (!user || !timingSafeEqual(Buffer.from(hash(password, user.salt)), Buffer.from(user.hash))) refuse(401, 'Wrong name or password');
  const session = randomBytes(32).toString('hex');
  data.sessions.set(session, { name, until: Date.now() + DAYS * DAY });
  return { session };
}

function setPassword(data, name, password) {
  const user = data.users.find(u => u.name === name), salt = randomBytes(16).toString('hex');
  Object.assign(user, { salt, hash: hash(password, salt) });
}

// The user of a session, or null.
function of(data, session) {
  const s = data.sessions.get(session);
  return s && s.until > Date.now() ? data.users.find(u => u.name === s.name) ?? null : null;
}

const endSessions = (data, name) => { for (const [key, s] of data.sessions) if (s.name === name) data.sessions.delete(key); };

function remove(data, name) {
  data.users = data.users.filter(u => u.name !== name);
  endSessions(data, name);
  return { removed: name };
}

module.exports = { add, signIn, setPassword, of, endSessions, remove };
