'use strict';
// Two real proofs, one of npm and one of PyPI (provenance.json, public data of both registries), and forged copies of them. The answer:
// every forgery that was found, and that both real ones are good and name their place.
const fs = require('fs'), path = require('path'), { generateKeyPairSync, sign } = require('crypto');

const REAL = JSON.parse(fs.readFileSync(path.join(__dirname, 'provenance.json'), 'utf8')), PLACES = { npm: 'https://github.com/sigstore/sigstore-js', PyPI: 'https://github.com/pypa/sampleproject' };
// The same four places in both forms: the statement, its signature, the entries in the log.
const parts = {
  npm: q => { const b = q.proof.attestations[0].bundle; return { envelope: b.dsseEnvelope, statement: 'payload', signed: b.dsseEnvelope.signatures[0], signature: 'sig', material: b.verificationMaterial, entries: 'tlogEntries' }; },
  PyPI: q => { const a = q.proof.attestation_bundles[0].attestations[0]; return { envelope: a.envelope, statement: 'statement', signed: a.envelope, signature: 'signature', material: a.verification_material, entries: 'transparency_entries' }; },
};
const TYPE = 'application/vnd.in-toto+json', text = bytes => Buffer.from(bytes, 'base64').toString('utf8'), coded = s => Buffer.from(s).toString('base64');
const forgeries = {
  'another file in the statement': p => { const s = JSON.parse(text(p.envelope[p.statement])); s.subject[0].digest = { sha256: '0'.repeat(64), sha512: '0'.repeat(128) }; p.envelope[p.statement] = coded(JSON.stringify(s)); },
  'one bit of the signature': p => { const s = Buffer.from(p.signed[p.signature], 'base64'); s[s.length - 1] ^= 1; p.signed[p.signature] = s.toString('base64'); },
  'signed with a key of its own': p => { const body = Buffer.from(p.envelope[p.statement], 'base64'); p.signed[p.signature] = sign('sha256', Buffer.concat([Buffer.from(`DSSEv1 ${TYPE.length} ${TYPE} ${body.length} `), body]), generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey).toString('base64'); },
  'not in the log': p => { p.material[p.entries] = []; },
  'another time in the log': p => { const e = p.material[p.entries][0]; e.integratedTime = String(+e.integratedTime + 10_000_000); },
  'a place that did not sign': (p, q) => { q.place = 'https://github.com/else/part'; },
  'a real proof of another file': (p, q) => { q.sum = `${q.sum.slice(1)}0`; },
  'a real proof of another part': (p, q) => { q.name += 'x'; },
};
const planted = Object.keys(PLACES).flatMap(kind => Object.keys(forgeries).map(f => `${kind}: ${f}`));

function look(run, folder) {
  const [questions, answers] = ['questions.json', 'answers.json'].map(f => path.join(folder, f));
  const forged = REAL.flatMap(real => Object.values(forgeries).map(forge => { const q = structuredClone(real); forge(parts[q.kind](q), q); return q; }));
  fs.writeFileSync(questions, JSON.stringify([...REAL, ...forged]));
  run([questions, answers]);
  const all = JSON.parse(fs.readFileSync(answers, 'utf8')), real = all.slice(0, REAL.length), others = all.slice(REAL.length);
  return { found: planted.filter((p, i) => others[i].state === 'false'), missed: planted.filter((p, i) => others[i].state !== 'false'), falseAlarms: REAL.filter((q, i) => real[i].state !== 'good' || real[i].place !== PLACES[q.kind]).map((q, i) => `${q.kind}: ${JSON.stringify(real[i])}`) };
}

module.exports = { REAL, parts, forgeries, planted, look, find: (run, folder) => { const { found, falseAlarms } = look(run, folder); return falseAlarms.length ? [] : [...found, 'both real proofs are good']; } };
