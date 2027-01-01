'use strict';
// Starts the engine "provenance", the verifier of Sigstore, which is a library: this file is the program around it.
//   <folder of the engine> --version
//   <folder of the engine> <file with the questions> <file for the answers>
// A question is { kind, name, sum, place, proof }: the registry, the name of the file that the proof has to be about, its checksum, the place
// of the code that the proof claims (or null), and the proof as the registry gives it. An answer is { state, place, why }:
//   "good"     signed by the place that `place` names, kept in the public log, and about this file
//   "false"    it is not; `why` says what is wrong
//   "unknown"  signed with a log that the keys of this release do not know, or in a form that nobody here understands
// It asks nobody: the keys come with the engine.
const fs = require('fs'), path = require('path'), { createRequire } = require('module');

const [folder, from, to] = process.argv.slice(2), load = createRequire(path.join(folder, 'start.js'));
if (from === '--version') { console.log(load('@sigstore/verify/package.json').version); process.exit(0); }

const { Verifier, toTrustMaterial, toSignedEntity } = load('@sigstore/verify'), { bundleFromJSON } = load('@sigstore/bundle'), { TrustedRoot } = load('@sigstore/protobuf-specs'), { X509Certificate } = load('@sigstore/core');
const KEYS = 'https://tuf-repo-cdn.sigstore.dev', IN_TOTO = 'application/vnd.in-toto+json';
const root = JSON.parse(Buffer.from(JSON.parse(fs.readFileSync(path.join(folder, 'keys', 'seeds.json'), 'utf8'))[KEYS].targets['trusted_root.json'], 'base64').toString('utf8'));
const verifier = new Verifier(toTrustMaterial(TrustedRoot.fromJSON(root)), { ctlogThreshold: 1, tlogThreshold: 1 }), idsOf = list => new Set(list.map(l => l.logId.keyId)), logs = idsOf(root.tlogs), certificateLogs = idsOf(root.ctlogs);

const refuse = message => { throw new Error(message); };
// The proofs of an answer in the form of Sigstore. PyPI has a form of its own (PEP 740) with the same content.
const bundles = {
  npm: proof => (proof.attestations ?? []).filter(a => a.predicateType?.startsWith('https://slsa.dev/provenance/')).map(a => a.bundle),
  PyPI: proof => (proof.attestation_bundles ?? []).flatMap(b => b.attestations).map(a => a.version !== 1 ? refuse(`version ${a.version}`) : ({
    mediaType: 'application/vnd.dev.sigstore.bundle.v0.3+json', verificationMaterial: { certificate: { rawBytes: a.verification_material.certificate }, tlogEntries: a.verification_material.transparency_entries },
    dsseEnvelope: { payload: a.envelope.statement, payloadType: IN_TOTO, signatures: [{ sig: a.envelope.signature }] },
  })),
};
// The place of the code as the authority wrote it into the certificate, or the address of the person who signed.
// Certificates from before 2023 have only the older field, without the address of GitHub.
const PLACE = '1.3.6.1.4.1.57264.1.12', OLDER = '1.3.6.1.4.1.57264.1.5';
function certificateOf(bundle) {
  const raw = bundle.verificationMaterial.certificate?.rawBytes ?? bundle.verificationMaterial.x509CertificateChain?.certificates?.[0]?.rawBytes;
  return raw ? X509Certificate.parse(Buffer.from(raw, 'base64')) : null;
}
function placeOf(certificate) {
  const named = certificate?.extension(PLACE)?.valueObj?.subs?.[0]?.value?.toString('utf8');
  const older = certificate?.extension(OLDER)?.value?.toString('utf8');
  return named ?? (older ? `https://github.com/${older}` : certificate?.subjectAltName ?? null);
}
// The signer writes the proof itself, so a place that stands in it counts only if the authority wrote the same one into the certificate.
const agrees = (claimed, signed) => { const [a, b] = [claimed.split(' ').pop(), signed].map(x => x.toLowerCase()); return a === b || b.endsWith(`/${a}`); };
// The name of a part of npm in a proof has "@" as "%40".
const same = (subject, { kind, name, sum }) => decodeURIComponent(subject.name).toLowerCase() === name.toLowerCase() && subject.digest?.[kind === 'npm' ? 'sha512' : 'sha256'] === sum;

function judge(question) {
  let all;
  if (!question.proof) return { state: 'unknown', place: null, why: 'the registry names it but does not hand it out' };
  try { all = bundles[question.kind](question.proof); } catch (e) { return { state: 'unknown', place: null, why: `a form that is not understood: ${e.message}` }; }
  if (!all.length) return { state: 'unknown', place: null, why: 'it has no proof in a form that is understood' };
  const places = new Set();
  for (const bundle of all) {
    try {
      const strange = (bundle.verificationMaterial.tlogEntries ?? []).find(e => !logs.has(e.logId?.keyId));
      const certificate = certificateOf(bundle);
      if (strange || certificate?.extSCT?.signedCertificateTimestamps.some(s => !certificateLogs.has(s.logID.toString('base64')))) return { state: 'unknown', place: null, why: 'it stands in a log that this release does not know' };
      if (bundle.dsseEnvelope?.payloadType !== IN_TOTO) return { state: 'unknown', place: null, why: 'it is signed in another form' };
      verifier.verify(toSignedEntity(bundleFromJSON(bundle)));
      if (!JSON.parse(Buffer.from(bundle.dsseEnvelope.payload, 'base64').toString('utf8')).subject?.some(s => same(s, question))) return { state: 'false', place: null, why: 'it is about another file' };
      const place = placeOf(certificate);
      if (question.place && place && !agrees(question.place, place)) return { state: 'false', place, why: `it claims to come from ${question.place}, but was signed by ${place}` };
      places.add(place);
    } catch (e) { return { state: 'false', place: null, why: `${e.code ?? e.name}: ${e.message}` }; }
  }
  return places.size === 1 ? { state: 'good', place: [...places][0], why: null } : { state: 'false', place: null, why: `its parts name different places: ${[...places].join(', ')}` };
}

fs.writeFileSync(to, JSON.stringify(JSON.parse(fs.readFileSync(from, 'utf8')).map(judge)));
