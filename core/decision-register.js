'use strict';
// The register of decisions (Spec 03, section 3.10; R4-37). It is worked out from the decision records of the project each time, and nobody keeps a second
// list. A record belongs to it as soon as it has a line "Topic:". Two active decisions with one topic and paths that overlap contradict each other: work on
// these paths waits until the owner has said which of them holds.
const { git } = require('./git.js');
const design = require('./design.js');
const objectives = require('./objectives.js');
const { overlap } = require('./patterns.js');

const STATUS = ['proposed', 'active', 'replaced'], TOPIC = /^[a-z0-9]+(?:-[a-z0-9]+)*$/, CLOSE = 0.6;
const plain = text => text.replace(/`/g, '').replace(/\.$/, '').trim(), list = text => text.split(',').map(plain).filter(Boolean);
// "docs/adr/0003-x.md", "0003-x.md" and a link to it name the same record. So does its topic, if only one other has it.
const targets = text => list(text.replace(/\[[^\]]*\]\(([^)]+)\)/g, '$1')).filter(t => !/^(?:nothing|none|[–—-])$/i.test(t));
const names = (word, file) => file === word || file.endsWith(`/${word.replace(/^(?:\.{1,2}\/)+/, '')}`);

// One record: { file, title, topic, paths, status, replaces, why }, or null if it names no topic. Without a status it counts as active: somebody decided it.
function entry(file, text) {
  const { fields } = design.read(text);
  if (!fields.topic) return null;
  return {
    file, title: /^#\s+(.+)$/m.exec(text)?.[1].trim() ?? file, topic: plain(fields.topic.text).toLowerCase(), paths: fields.paths ? list(fields.paths.text) : [],
    status: fields.status ? /^[a-z]*/.exec(plain(fields.status.text).toLowerCase())[0] : 'active', replaces: fields.replaces ? targets(fields.replaces.text) : [], why: fields.chosen?.text ?? null,
  };
}

// The register of some records, a Map or list of [file, text]. What an active decision replaces no longer counts, whatever its own line says.
// `settled`: files that the owner's answer to a card put aside.
function build(texts, settled = []) {
  const all = [...texts].flatMap(([file, text]) => entry(file, text) ?? []).sort((a, b) => a.file < b.file ? -1 : 1), active = all.filter(e => e.status === 'active');
  const by = e => settled.includes(e.file) ? 'the owner' : active.find(o => o !== e && !settled.includes(o.file) && o.replaces.some(r => names(r, e.file)))?.file ?? null;
  return all.map(e => { const other = by(e); return { ...e, status: other ? 'replaced' : e.status, replacedBy: other }; });
}

// Pairs of active decisions that contradict each other: [{ topic, files: [the newer by its name first], paths, decisions }]
function conflicts(register) {
  const active = register.filter(e => e.status === 'active');
  return active.flatMap((a, i) => active.slice(i + 1).filter(b => b.topic === a.topic && a.paths.some(p => b.paths.some(q => overlap(p, q))))
    .map(b => ({ topic: a.topic, files: [b.file, a.file], paths: [...new Set([...a.paths.filter(p => b.paths.some(q => overlap(p, q))), ...b.paths.filter(p => a.paths.some(q => overlap(p, q)))])], decisions: [b, a] })));
}
// The conflicts that a package with these paths would build on.
const touching = (found, touches) => found.filter(c => c.paths.some(p => touches.some(t => overlap(p, t))));
// The active decisions about these files.
const about = (register, files) => register.filter(e => e.status === 'active' && e.paths.some(p => files.some(f => overlap(p, f))));

// How alike two names are, from 0 to 1, by the pairs of letters that they share.
function alike(a, b) {
  const pairs = t => { const s = t.replace(/-/g, ''); return Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)); }, x = pairs(a), y = pairs(b), both = [...y];
  const shared = x.filter(p => { const i = both.indexOf(p); if (i >= 0) both.splice(i, 1); return i >= 0; }).length;
  return x.length + y.length ? 2 * shared / (x.length + y.length) : 0;
}
const similar = (topic, topics) => topics.map(t => [t, alike(topic, t)]).filter(([, n]) => n >= CLOSE).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 3);

// What is wrong with a new or changed record: { faults, notes }, each { path, message }. `others`: the register of all other records.
function judge(file, text, others) {
  const { fields } = design.read(text), faults = [], notes = [], fault = (line, message) => faults.push({ path: `${file}:${line}`, message }), e = entry(file, text);
  if (!e) return { faults: [{ path: `${file}:1`, message: 'does not say "Topic: <short-name>", so nobody would see that another decision contradicts it' }], notes };
  if (!TOPIC.test(e.topic)) fault(fields.topic.line, `the topic "${e.topic}" is no short name such as data-access`);
  if (!e.paths.length) fault(fields.topic.line, 'does not say which files it concerns ("Paths: src/data/**, …")');
  if (!STATUS.includes(e.status)) fault(fields.status.line, `the status "${fields.status.text}" is none of: ${STATUS.join(', ')}`);
  for (const r of e.replaces) if (!others.some(o => names(r, o.file))) fault(fields.replaces.line, `replaces "${r}", and there is no record with a topic of this name`);
  const topics = [...new Set(others.map(o => o.topic))];
  if (TOPIC.test(e.topic) && topics.length && !topics.includes(e.topic)) { const near = similar(e.topic, topics); if (near.length) notes.push({ path: `${file}:${fields.topic.line}`, message: `the topic "${e.topic}" is new. Similar ones are there already: ${near.join(', ')}. One subject needs one name` }); }
  return { faults, notes };
}

// The register at a commit. Only files that can hold a record are read.
async function at(root, commit, settled = []) {
  const { exitCode, stdout } = await git(['grep', '-l', '-z', '-i', '-E', 'topic[*_`]*[[:space:]]*:', commit, '--', '*.md'], { cwd: root, accept: [0, 1] });
  const files = exitCode ? [] : stdout.split('\0').filter(Boolean).map(f => f.slice(commit.length + 1)), texts = await objectives.blobs(root, files.map(f => [commit, f]));
  return build(files.map((f, i) => [f, texts[i]]).filter(([, t]) => t !== null), settled);
}

// The files that the owner's answers put aside. `cards`: core/cards.js, all().
const settledBy = cards => cards.filter(c => c.about === 'decisions' && ['first', 'second'].includes(c.answer?.option)).map(c => c.files[c.answer.option === 'first' ? 1 : 0]);

module.exports = { STATUS, entry, build, conflicts, touching, about, similar, judge, at, settledBy };
