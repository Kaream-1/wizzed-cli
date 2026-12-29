'use strict';
// Two sessions that use the whole product after the accept session (Spec 03, section 7.2). One acts as a user who knows only who they are and what they
// want (R3-38). Another follows the documents word for word (R3-48). They are never the same: the first must not know the steps, and the second must not
// help itself with what it knows. Neither gets the plan, the contract, the list of journeys, the tests, or what another session said.
const fs = require('fs'), path = require('path');
const accept = require('./accept.js');
const documents = require('./documents.js');
const engines = require('./engines.js');
const journeys = require('./journeys.js');
const { matches } = require('./paths.js');
const pictures = require('./pictures.js');
const { extract } = require('./review-answer.js');
const schemaCheck = require('./schema-check.js');

const PICTURES = 'wz-pictures', START = 'start', USE = 'use';
const text = { type: 'string', pattern: '\\S' }, orNull = { type: ['string', 'null'] };
const FORM = {
  type: 'object', required: ['started', 'walks', 'findings', 'notChecked'],
  properties: {
    started: { type: 'boolean' }, notChecked: { type: 'array', items: text },
    walks: { type: 'array', items: { type: 'object', required: ['id', 'reached', 'why'], properties: { id: text, reached: { enum: ['yes', 'no', 'unproven'] }, why: text } } },
    findings: { type: 'array', items: { type: 'object', required: ['walk', 'kind', 'what', 'repeat', 'seen'], properties: { walk: text, kind: { enum: ['defect', 'taste'] }, what: text, repeat: text, seen: text, picture: orNull } } },
  },
};
const EXAMPLE = {
  started: true, walks: [{ id: 'the id from the list', reached: 'yes | no | unproven', why: 'what you saw at the end, in one or two sentences' }],
  findings: [{ walk: 'the id from the list', kind: 'defect | taste', what: 'what is wrong, in one sentence', repeat: 'every step from the start, so that somebody else sees the same', seen: 'what came back, word for word', picture: `${PICTURES}/name.png, or null` }],
  notChecked: ['what you left out, and why'],
};

// { value, faults }
function read(answer, ids, root) {
  const value = extract(answer);
  if (!value) return { value: null, faults: ['there is no JSON object in the answer'] };
  const faults = schemaCheck.check(FORM, value).map(f => `${f.path ? `${f.path}: ` : ''}${f.message}`);
  if (faults.length) return { value: null, faults };
  for (const id of ids) if (value.walks.filter(w => w.id === id).length !== 1) faults.push(`walks: "${id}" needs exactly one answer`);
  for (const w of value.walks) {
    if (!ids.includes(w.id)) faults.push(`walks: "${w.id}" is not in the list`);
    if (w.reached === 'no' && !value.findings.some(f => f.walk === w.id && f.kind === 'defect')) faults.push(`walks: "${w.id}" is no, and no finding of the kind "defect" says why`);
    if (w.reached === 'yes' && !value.started) faults.push(`walks: "${w.id}" is yes, although the product was not started`);
  }
  value.findings.forEach((f, i) => {
    if (!ids.includes(f.walk)) faults.push(`findings[${i}].walk: "${f.walk}" is not in the list`);
    if (f.picture && !pictureIn(root, f.picture)) faults.push(`findings[${i}].picture: there is no picture ${f.picture}. Pictures belong into ${PICTURES}`);
  });
  return { value, faults };
}
const patterns = [`${PICTURES}/*`];
const nameOf = file => file.replaceAll('\\', '/').replace(/^\.\//, '');
const pictureIn = (root, file) => pictures.look(root, patterns).has(nameOf(file));

// --- What each of them gets ---

const kindsOf = (profile, file) => new Set((profile.documents ?? []).filter(d => d.paths.some(p => matches(p, file))).flatMap(d => d.kinds));
// What tells the way: the list itself, the profile with its commands, the tests, the description, and documents that this session must not know.
const away = (profile, readable) => f => {
  if (f === 'wizzed.json' || journeys.isList(profile, f) || (profile.tests?.paths ?? []).some(p => matches(p, f)) || f.startsWith(`${require('./behaviour.js').folderOf(profile)}/`)) return true;
  const kinds = kindsOf(profile, f);
  return kinds.size > 0 && !readable.some(k => kinds.has(k));
};
// The documents that the second session follows.
const guides = (profile, files) => files.filter(f => { const kinds = kindsOf(profile, f); return kinds.has(START) || kinds.has(USE); }).sort();

const KINDS = {
  user: {
    name: 'as-user', readable: [START],
    list: (chosen, value) => chosen.map(j => { const u = value.users.find(x => x.id === j.user); return `- "${j.id}": You are: ${u.who}. You want in general: ${u.wants}. Where you begin: ${j.start}. What you want to have at the end: ${j.goal}`; }),
    head: 'Try to reach each of these goals, each time as this person:',
  },
  guide: { name: 'follow', readable: [START, USE], list: chosen => chosen.map(j => `- "${j.id}"`), head: 'Follow each of these documents from its first line to its last:' },
};

function taskOf(instructions, kind, chosen, value, folder, tools) {
  return [
    instructions, '', 'Your last message is only this JSON object, filled in. `findings` is empty if nothing is wrong:', '', JSON.stringify(EXAMPLE, null, 1), '',
    '# The product', '', `It is in ${folder}. This is a copy that is thrown away afterwards.`,
    `Pictures go into the folder ${path.join(folder, PICTURES)}, which is there already.`,
    ...(tools.length ? [`Programs that help you to use it like a person: ${tools.join(', ')}. The environment variable WZ_ENGINES holds an object: for each of them "words", the program with its first words, and "env", its environment. \`<words> --help\` says what it can do.`] : []), '',
    KINDS[kind].head, ...KINDS[kind].list(chosen, value), '',
  ].join('\n');
}

// One walk through the product: { started, walks, findings, notChecked, by }. `chosen`: the journeys, or [{ id: document }].
async function walk(at, kind, { commit, chosen, value = null, level, author, objective, signal, tools = [], run }) {
  const { name, readable } = KINDS[kind], ids = chosen.map(j => j.id);
  return accept.converse(at, { name, commit, level, author, objective, signal, away: away(at.profile, readable), run, set: await engines.forScript(tools, process.env),
    before: root => fs.mkdirSync(path.join(root, PICTURES), { recursive: true }),
    task: (instructions, root) => taskOf(instructions, kind, chosen, value, root, tools),
    read: (answer, root) => read(answer, ids, root),
    after({ value: said, by }, root) {
      const kept = pictures.keep(at.profile.project, root, patterns, new Map());
      return { started: said.started, walks: said.walks.map(({ id, reached, why }) => ({ id, reached, why })), notChecked: said.notChecked, by,
        findings: said.findings.map(({ walk: id, kind: sort, what, repeat, seen, picture }) => ({ walk: id, kind: sort, what, repeat, seen, picture: picture ? kept.find(p => p.name === nameOf(picture)) ?? null : null })) };
    } });
}

module.exports = { walk, read, taskOf, away, guides, PICTURES };
