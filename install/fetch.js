'use strict';
// Brings the files of engines to this device: from the files kept here, from a folder, or from the maker (R1-27, R1-29).
// Whatever the way is, only the file with the checksum of the release is taken. Another address is never tried.
const fs = require('fs'), path = require('path');
const { randomBytes, createHash, hash } = require('crypto');
const { home } = require('../core/config.js');

const TRIES = 3, REDIRECTS = 5, SILENCE = 60_000;
const kept = file => home('engines', 'files', file.sha256);
const baseName = file => decodeURIComponent(new URL(file.url).pathname.split('/').pop());

class Refused extends Error {}

// The content if the place holds exactly this file, otherwise null.
function readIfRight(place, file) {
  let data;
  try { data = fs.readFileSync(place); } catch (e) { if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(e.code)) return null; throw e; }
  return hash('sha256', data) === file.sha256 ? data : null;
}

// Follows only redirects to hosts that the release names.
async function open(file, signal) {
  let address = new URL(file.url);
  for (let i = 0; i <= REDIRECTS; i++) {
    const r = await fetch(address, { redirect: 'manual', signal });
    if (r.status === 200) return r;
    await r.body?.cancel();
    if (r.status < 300 || r.status > 399) throw Object.assign(new Error(`${address.host} answered ${r.status}`), { final: r.status < 500 && r.status !== 429 });
    const next = new URL(r.headers.get('location') ?? '', address);
    if (next.host !== address.host && !(file.redirects ?? []).includes(next.host)) throw new Refused(`${address.host} leads to ${next.host}, which the release does not name`);
    if (next.protocol !== address.protocol) throw new Refused(`${address.host} leads to an address without protection`);
    address = next;
  }
  throw new Refused(`${address.host} leads on without an end`);
}

async function download(file) {
  const stop = new AbortController(), chunks = [], sum = createHash('sha256');
  let bytes = 0, timer;
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('no answer')), SILENCE); };
  try {
    wait();
    for await (const chunk of (await open(file, stop.signal)).body) {
      wait();
      if ((bytes += chunk.length) > file.bytes) throw new Refused(`the file is larger than ${file.bytes} bytes`);
      chunks.push(chunk); sum.update(chunk);
    }
  } finally { clearTimeout(timer); }
  if (sum.digest('hex') !== file.sha256) throw new Refused('the file has another checksum than the release names');
  return Buffer.concat(chunks);
}

function keep(file, data) {
  const place = kept(file), draft = `${place}.${randomBytes(4).toString('hex')}.tmp`;
  fs.mkdirSync(path.dirname(place), { recursive: true });
  try { fs.writeFileSync(draft, data, { flush: true }); fs.renameSync(draft, place); } finally { fs.rmSync(draft, { force: true }); }
}

// { data, from }: from is "kept", "folder" or "maker". An error says why there is no such file; `more` is added to it.
// A part that may not be passed on is not taken from a folder: it comes from its maker each time.
async function obtain(file, { folder, mayBePassedOn = true, offline = false } = {}) {
  let data = readIfRight(kept(file), file);
  if (data) return { data, from: 'kept' };
  let more = '';
  if (folder) {
    const places = [file.sha256, baseName(file)].map(n => path.join(folder, n));
    if (!mayBePassedOn) more = '. It may not be passed on, so it is not taken from the folder';
    else {
      for (const place of places) if ((data = readIfRight(place, file))) { keep(file, data); return { data, from: 'folder' }; }
      if (places.some(p => fs.existsSync(p))) more = '. The one in the folder has another checksum';
    }
  }
  if (offline) throw new Error(`${file.url}: not kept on this device${more}`);
  for (let i = 1; ; i++) {
    try { data = await download(file); break; } catch (e) {
      const why = e.cause?.code ?? e.cause?.message ?? e.message;
      if (e instanceof Refused || e.final || i === TRIES) throw new Error(`${file.url}: ${why}${more}`);
      await new Promise(r => setTimeout(r, 1000 * i));
    }
  }
  keep(file, data);
  return { data, from: 'maker' };
}

module.exports = { obtain, kept };
