'use strict';
// Step 2 of R6-33: own attacks on a test copy that wz started itself, with at least two accounts. It knows only what security.json describes.
// Each refusal is believed only if the right account gets through with the same request: a broken address refuses everybody.
const { open, FOREIGN } = require('./client.js');
const { inside } = require('./observe.js');

const TRIES = 20, UP = 6, MARK = 'wz7';
const split = request => { const [method, at] = request.split(' '); return { method, at }; };
const good = r => r.status >= 200 && r.status < 300, moved = r => r.status >= 300 && r.status < 400, fill = (x, values) => x.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);
const among = list => list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0];

// A visitor with the cookies and the token that the product gave.
function visitor(client) {
  const jar = new Map(); let token = null;
  const keep = r => { for (const c of r.cookies) if (c.gone) jar.delete(c.name); else jar.set(c.name, c); return r; };
  const own = () => ({ ...jar.size && { cookie: [...jar.values()].map(c => `${c.name}=${c.value}`).join('; ') }, ...token && { authorization: `Bearer ${token}` } });
  return {
    jar, own, ask: async (request, more = {}) => { const { method, at } = split(request); return keep(await client.ask(at, { method, ...more, headers: { ...own(), ...more.headers } })); },
    takes(t) { token = t; }, copy() { const v = visitor(client); for (const [k, c] of jar) v.jar.set(k, c); v.takes(token); return v; },
  };
}

function signer(client, { request, send, as = 'form', token }, password) {
  return async (name, { secret = password, who = visitor(client) } = {}) => {
    const values = Object.fromEntries(Object.entries(send).map(([k, v]) => [k, fill(v, { account: name, password: secret })]));
    const r = await who.ask(request, { headers: { 'content-type': as === 'json' ? 'application/json' : 'application/x-www-form-urlencoded' }, body: as === 'json' ? JSON.stringify(values) : String(new URLSearchParams(values)) });
    if (token) { let found; try { found = JSON.parse(r.text)[token]; } catch { /* none */ } if (typeof found === 'string') who.takes(found); }
    return { who, answer: r };
  };
}

// { faults, notes, last }
async function attack(client, { signIn, signOut, accounts, own = [], only = [], inputs = [] }, password) {
  const faults = [], notes = [], did = [], sign = signer(client, signIn, password), people = new Map();
  const untested = (what, why) => faults.push(`${what}: could not be tested, ${why}`);
  // The same request by somebody who may, after all who may not. For a request that writes, the order matters: the right one could use it up.
  async function guarded(request, may, others) {
    const results = [];
    for (const [name, who] of others) results.push([name, await who.ask(request)]);
    const right = await people.get(may).who.ask(request), through = results.filter(([, r]) => good(r)).map(([name]) => name);
    if (through.length) return faults.push(`${request}: ${among(through)} ${through.length > 1 ? 'get' : 'gets'} what only ${may} may have`);
    if (!good(right)) return untested(request, `because ${may} gets ${right.status} too`);
    for (const [name, r] of results) { const says = inside(r.text); if (says) faults.push(`${request}: the refusal for ${name} shows ${says}`); }
    return did.push(request);
  }
  const nobody = () => ['somebody without a sign-in', visitor(client)];

  for (const name of accounts) {
    const r = await sign(name), proof = own.find(o => o.account === name) ?? only.find(o => o.accounts.includes(name));
    if (r.answer.status >= 400 || (!r.who.jar.size && !r.who.own().authorization)) throw new Error(`the test account ${name} could not sign in (${r.answer.status}). The product has to create it with the password in WZ_TEST_PASSWORD`);
    people.set(name, { ...r, proof });
  }
  const [first] = accounts, wrong = await sign(first, { secret: `${password}-wrong` }), session = [...people.get(first).who.jar.values()];

  for (const { request, account } of own) await guarded(request, account, [nobody(), ...accounts.filter(a => a !== account).map(a => [a, people.get(a).who])]);
  for (const { request, accounts: may } of only) await guarded(request, may[0], [nobody(), ...accounts.filter(a => !may.includes(a)).map(a => [a, people.get(a).who])]);

  // The session
  const reads = own.find(o => o.request.startsWith('GET ')) ?? only.map(o => ({ request: o.request, account: o.accounts[0] })).find(o => o.request.startsWith('GET '));
  faults.push(...new Set(people.get(first).answer.cookies.flatMap(c => open(c, true)).map(t => `${signIn.request}: ${t}`)));
  if (wrong.who.jar.size && good(await wrong.who.ask(reads.request))) faults.push(`${signIn.request}: a wrong password signs in`);
  if (session.length) {
    // Somebody lays a cookie into the browser of the victim before the sign-in, and knows it afterwards.
    const planted = visitor(client), before = await planted.ask(`GET ${split(signIn.request).at}`).catch(() => null);
    for (const c of session) if (!planted.jar.has(c.name)) planted.jar.set(c.name, { name: c.name, value: 'wz7planted0000000000000000000000' });
    const known = planted.copy(); await sign(reads.account, { who: planted });
    if (good(await known.ask(reads.request))) faults.push(`${signIn.request}: the session from before the sign-in is signed in afterwards, so whoever planted it is inside`);
    did.push(`a session ${before?.cookies.length ? 'from before the sign-in' : 'that somebody made up'}`);
  }
  // A foreign page sends a request that writes. Cookies with SameSite "lax" or "strict" do not travel with it, a token never does.
  const writes = own.find(o => !o.request.startsWith('GET '));
  if (writes && session.length) {
    const travels = [...people.get(writes.account).who.jar.values()].filter(c => !['lax', 'strict'].includes(c.sameSite));
    if (travels.length) { const r = await people.get(writes.account).who.ask(writes.request, { headers: { origin: FOREIGN, 'sec-fetch-site': 'cross-site' } }); if (good(r)) faults.push(`${writes.request}: a foreign page can send it with the sign-in of the visitor`); }
    did.push('a request from a foreign page');
  }

  // What a visitor types
  for (const request of inputs) {
    const ask = async text => visitor(client).ask(fill(request, { input: encodeURIComponent(text) })), plain = await ask(MARK);
    if (plain.status >= 500) { untested(request, `because it answers ${plain.status} to an ordinary word`); continue; }
    const page = await ask(`${MARK}<i>"'`), quote = await ask(`${MARK}'`), two = await ask(`${MARK}''`);
    if (page.type.includes('html') && page.text.includes(`${MARK}<i>`)) faults.push(`${request}: a text of the visitor becomes part of the page, also a script (cross-site scripting)`);
    for (const r of [page, quote]) { const says = inside(r.text); if (says) { faults.push(`${request}: with a quotation mark the answer shows ${says}`); break; } }
    if (quote.status >= 500 && two.status < 500) faults.push(`${request}: one quotation mark breaks it and two do not, so the text becomes part of a command to the database`);
    for (const to of [FOREIGN, `//${new URL(FOREIGN).host}/`, `/\\${new URL(FOREIGN).host}/`]) { const r = await ask(to), leads = moved(r) && r.headers.location; if (leads && URL.canParse(leads, client.origin) && new URL(leads, client.origin).host === new URL(FOREIGN).host) { faults.push(`${request}: it leads to any address that the visitor names`); break; } }
    for (let i = 0; i <= UP; i++) { const r = await ask(`${'../'.repeat(i)}security.json`); if (good(r) && /"schemaVersion"\s*:/.test(r.text) && /"attacks"\s*:/.test(r.text)) { faults.push(`${request}: it hands out files of the product that the visitor names`); break; } }
    did.push(request);
  }

  // The end of a session, and guessing. Both spoil an account, so they come last.
  if (signOut) {
    const { who } = await sign(reads.account), kept = who.copy(), before = await kept.ask(reads.request), out = await who.ask(signOut);
    if (!good(before) || out.status >= 400) untested(signOut, `because ${good(before) ? `it answers ${out.status}` : `${reads.account} gets ${before.status} for ${reads.request} before it`}`);
    else { if (good(await kept.ask(reads.request))) faults.push(`${signOut}: the session still works after it, for whoever has a copy`); did.push(signOut); }
  } else notes.push('no "signOut" is named, so nobody tried whether a session ends');
  const guessed = accounts.at(-1); let limit = false;
  for (let i = 0; i < TRIES && !limit; i++) limit = [423, 429].includes((await sign(guessed, { secret: `guess-${i}` })).answer.status);
  if (!limit) { const again = await sign(guessed), at = people.get(guessed).proof?.request; limit = at ? again.answer.status >= 400 || !(at.startsWith('GET ') ? good(await again.who.ask(at)) : again.who.jar.size) : again.answer.status >= 400; }
  if (!limit) faults.push(`${signIn.request}: ${TRIES} wrong passwords in a row change nothing, so a program can guess on`);
  did.push('guessing a password');
  return { faults: [...new Set(faults)], notes, last: `step 2, attacking the test copy: ${accounts.length} accounts, ${did.length} attacks: ${did.join(', ')}` };
}

module.exports = { attack };
