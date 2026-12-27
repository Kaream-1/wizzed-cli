'use strict';
// Findings (Spec 06, section 3.2; R3-21, R3-22): facts with a status and evidence, in .wizzed/findings/<id>.json. "Confirmed" needs evidence
// that is still there. Each piece names a file of the project or an address, with a checksum of what was read. wz asks no address.
const fs = require('fs'), path = require('path');
const { readObjects } = require('./git.js');
const documents = require('./documents.js');
const { sha256 } = require('./records.js');
const schemaCheck = require('./schema-check.js');

const FOLDER = '.wizzed/findings', PLACE = /^\.wizzed\/findings\/([^/]+)\.json$/, ADDRESS = /^https:\/\/[^\s/@]+(\/\S*)?$/;
const KINDS = ['command', 'file', 'document', 'recording', 'screenshot'];
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const parse = (text, label, id) => schemaCheck.parse('finding', text, label, f => f.id === id ? [] : [{ path: 'id', message: `must be "${id}", like the name of the file` }]);

// Git may change the line breaks of a text, so its checksum counts with both kinds.
function hasSum(data, sum) {
  if (sha256(data) === sum) return true;
  const lines = data.toString('latin1').replaceAll('\r\n', '\n');
  return [lines, lines.replaceAll('\n', '\r\n')].some(text => sha256(Buffer.from(text, 'latin1')) === sum);
}

// What one finding is worth: { faults, status, why }. `dataOf(ref)` gives the bytes of a file, or null if it is not there.
function judge(finding, dataOf, kinds = KINDS) {
  const { status, evidence, notFound, searchComplete } = finding, faults = [], changed = [];
  evidence.forEach((e, i) => {
    if (!kinds.includes(e.kind)) faults.push(`evidence[${i}].kind: "${e.kind}" is not known here. Known: ${kinds.join(', ')}`);
    if (ADDRESS.test(e.ref)) return;
    const data = dataOf(e.ref);
    if (data === null) { if (status === 'confirmed') faults.push(`it is "confirmed", but its evidence ${e.ref} is not there`); } else if (!hasSum(data, e.sha256)) changed.push(e.ref);
  });
  if (status === 'confirmed' && !evidence.length) faults.push('it is "confirmed" without evidence');
  if (status === 'confirmed' && notFound && !searchComplete) faults.push('that something was not found is "unknown" as long as the search is not described as complete');
  if (status !== 'confirmed' || !changed.length) return { faults, status, why: null };
  return { faults, status: 'unknown', why: `its evidence changed: ${changed.join(', ')}` };
}

// Where findings can lie: { files: Map or Set of paths, read(paths) → Map path → bytes }
async function atCommit(root, commit) {
  const files = await documents.tree(root, commit);
  return { files, async read(list) {
    const objects = await readObjects(root, list.map(f => `${commit}:${f}`));
    return new Map(list.flatMap((f, i) => objects[i]?.type === 'blob' ? [[f, objects[i].data]] : []));
  } };
}
async function inWorktree(root) {
  const files = new Set(await documents.filesHere(root));
  return { files, read: async list => new Map(list.map(f => [f, path.join(root, f)]).filter(([, place]) => fs.statSync(place, { throwIfNoEntry: false })?.isFile()).map(([f, place]) => [f, fs.readFileSync(place)])) };
}

// Every finding there: { files, faults: [{ file, what, message }], findings: [{ id, status, why }] }
async function look({ files, read }, kinds) {
  const list = [...files.keys()].filter(f => PLACE.test(f)).sort(), texts = await read(list), faults = [], valid = [], findings = [];
  const fault = (file, message) => faults.push({ file, what: message, message });
  for (const file of list) {
    try { valid.push([file, parse((texts.get(file) ?? '').toString('utf8'), file, PLACE.exec(file)[1])]); } catch (e) {
      if (!['INVALID_FILE', 'UNKNOWN_VERSION'].includes(e.code)) throw e;
      for (const x of e.errors) fault(file, x.message.replace(`${file}: `, ''));
    }
  }
  const data = await read([...new Set(valid.flatMap(([, f]) => f.evidence.map(e => e.ref)))].filter(ref => files.has(ref)));
  for (const [file, f] of valid) {
    const r = judge(f, ref => data.get(ref) ?? null, kinds);
    for (const message of r.faults) fault(file, message);
    findings.push({ id: f.id, status: r.status, why: r.why });
  }
  return { files, faults, findings };
}

// The check `wz.findings`. Only what this change breaks fails; `place` gives the state that is judged.
const check = (profile, stage, base, place) => ({
  id: 'wz.findings', purpose: 'other', stage, needs: [],
  async work({ root, log }) {
    const kinds = [...KINDS, ...profile.evidenceKinds ?? []], now = await look(await place(root), kinds);
    const then = now.faults.length ? await look(await atCommit(root, base), kinds) : { files: new Map(), faults: [] };
    return documents.conclude(log, { ...documents.compare(now, then), good: count(now.findings.length, 'finding'), notes: now.findings.filter(f => f.why).map(f => `${f.id} counts as unknown until it is checked again: ${f.why}`) });
  },
});

// For the final check: [] in a project without findings.
const checks = (profile, { commit, base }, files) => files.some(f => PLACE.test(f)) ? [check(profile, 'full', base, root => atCommit(root, commit))] : [];
// The same for the worktree, while working.
const here = (profile, root, base) => fs.existsSync(path.join(root, FOLDER)) ? [check(profile, 'fast', base, inWorktree)] : [];

module.exports = { KINDS, parse, judge, look, atCommit, checks, here };
