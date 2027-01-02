'use strict';
// target.json, in the folder of the component: what may be done to a running product (R6-22). It counts only as it stands on the target branch,
// because there the owner accepted it. What a branch writes into it allows nothing.
const schemaCheck = require('../../core/schema-check.js');
const { before } = require('../common/before.js');

const FILE = 'target.json', HERE = '.', COPY = 'test copy';
const LOCAL = /^(localhost|127(\.\d+){3}|\[::1\])$/;
const isHere = address => address === HERE || LOCAL.test(new URL(address).hostname);

const parse = text => schemaCheck.parse('target', text, FILE, t => [
  ...t.target !== HERE && !URL.canParse(t.target) ? [{ path: 'target', message: 'is no address' }] : [],
  ...t.actions.includes('attack-test') && t.environment !== COPY ? [{ path: 'actions', message: `"attack-test" is allowed only with the environment "${COPY}"` }] : [],
]);
// The present text is looked at too, so that a broken one never gets to the target branch.
async function read(folder, env = process.env) {
  const files = await before(folder, env), [there, now] = await Promise.all([files.textBefore(FILE), files.textNow(FILE)]);
  if (now !== null) parse(now);
  return there === null ? null : parse(there);
}

const host = address => new URL(address).host.toLowerCase().replace(/\.(?=:|$)/, '');

// Why this action may not be done there, or null. `address`: "." for the copy that wz starts, or an origin. `known`: public addresses of the product.
function refusal(permission, action, address, known = []) {
  const at = address === HERE ? 'the copy that wz starts here' : address;
  if (action === 'observe' && isHere(address)) return null;
  if (action === 'attack-test' && address !== HERE && known.some(k => host(k) === host(address))) return `${at} is the public address of this product. An attack goes only against a test copy`;
  if (!permission) return `nobody allowed "${action}" for ${at}: there is no ${FILE} on the target branch. It counts only once the owner has accepted it there`;
  if (permission.target !== address && (address === HERE || permission.target === HERE || new URL(permission.target).origin !== new URL(address).origin)) return `${FILE} speaks of ${permission.target === HERE ? 'the copy that wz starts here' : permission.target}, and not of ${at}`;
  if (!permission.actions.includes(action)) return `${FILE} does not allow "${action}" for ${at}`;
  return null;
}

// What is never asked: each place and everything below it. The server may read "%61" as "a", so both spellings count.
function offLimits(permission) {
  const plain = p => { let text = p; try { text = decodeURIComponent(p); } catch { /* as it stands */ } return text.replace(/\/+/g, '/').toLowerCase(); }, all = (permission?.offLimits ?? []).map(p => plain(p).replace(/\/$/, ''));
  return at => { const own = plain(at.split(/[?#]/)[0]); return all.some(p => own === p || own.startsWith(`${p}/`)); };
}

module.exports = { FILE, HERE, parse, read, refusal, offLimits, isHere };
