'use strict';
// Decision cards (Spec 03, section 3.5; E3-04): what only the owner can decide, as a question with options. A card is a file of this device and never
// changes. Its ID comes from what it is about, so the same question is never asked twice. The answer is a decision record that names the card.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { createFile } = require('./files.js');
const { sumOf } = require('./grants.js');
const { covers } = require('./patterns.js');
const schemaCheck = require('./schema-check.js');
const { notUndoable: LIST } = require('../schema/defaults.json');

const REASONS = ['requirement', 'money', 'account', 'publication', 'not-undoable', 'outside-mandate'];
const AMOUNT = /[$€£]\s*\d|\d[\d.,]*\s*(?:[%$€£]|[A-Z]{3}\b)/, WORD = /\p{L}{3}/u;
// Whether a reason fits its fact (R3-67): null, or what is wrong. With the contract, what a session says is compared with it.
function unfit({ reason, fact }, contract = null) {
  const text = (fact ?? '').trim();
  if (!REASONS.includes(reason)) return reason ? `"${reason}" is none of the six reasons (${REASONS.join(', ')})` : `it has none of the six reasons (${REASONS.join(', ')})`;
  if (!text) return `"${reason}" names no fact`;
  if (reason === 'money' && !AMOUNT.test(text)) return `"money" names no amount with its currency: "${text}"`;
  if (reason === 'account' && !WORD.test(text)) return '"account" does not say for what';
  if (reason === 'publication' && !WORD.test(text)) return '"publication" does not say where';
  if (reason === 'not-undoable' && !LIST.some(l => l.id === text)) return `"${text}" is not on the list of what cannot be undone (${LIST.map(l => l.id).join(', ')})`;
  if (!contract) return null;
  if (reason === 'requirement' && !contract.acceptance.some(a => [a.id, ...a.requirements ?? []].some(id => text.split(/[\s,]+/).includes(id)))) return `the contract has no acceptance item or requirement "${text}"`;
  if (reason === 'outside-mandate' && text.split(/[\s,]+/).filter(Boolean).every(p => covers(contract.mandate.paths, p))) return `"${text}" is inside the mandate`;
  return null;
}
// What each option means for the decision record. "words": the owner has to say something, because the next session needs it.
const MEANS = { allow: { decision: 'accept' }, 'go-on': { decision: 'accept', words: true }, 'once-more': { decision: 'accept' }, 'another-way': { decision: 'return', words: true }, answer: { decision: 'accept', words: true }, first: { decision: 'accept' }, second: { decision: 'accept' }, stop: { decision: 'reject' } };
const STOP = { id: 'stop', text: 'Leave it', effect: 'Nothing is widened. This work stays where it is, and what needs it waits' };
const OPTIONS = {
  plan: [{ id: 'allow', text: 'Allow exactly this', effect: 'The plan changes as shown. The mandate is widened once, for these packages as they stand here' }, { id: 'another-way', text: 'Look for another way', effect: 'A session plans again with your words' }, STOP],
  requirement: [{ id: 'another-way', text: 'Look for another way', effect: 'A session plans again with your words' }, STOP],
  dependency: [{ id: 'allow', text: 'Allow these files', effect: 'This package may change them, and no other one' }, { id: 'another-way', text: 'Do without', effect: 'The next session takes the change back and gets your words' }, STOP],
  owner: [{ id: 'go-on', text: 'It is decided', effect: 'The next session gets your words and goes on' }, STOP],
  assumption: [{ id: 'answer', text: 'This is the answer', effect: 'Your words take the place of what stands there for now, and the work that waits goes on' }, STOP],
  replans: [{ id: 'once-more', text: 'Plan once more', effect: 'One more session may correct the plan. Your words go with it' }, STOP],
  share: [{ id: 'once-more', text: 'Go on for seven days', effect: 'In the next seven days the objective may use as much again as its mandate allows' }, STOP],
  decisions: [{ id: 'first', text: 'The first one holds', effect: 'The other one counts as replaced, and the work on these files goes on' }, { id: 'second', text: 'The second one holds', effect: 'The other one counts as replaced, and the work on these files goes on' }, { id: 'stop', text: 'Leave it', effect: 'Both stay as they are, and work on these files waits' }],
  deviation: [{ id: 'allow', text: 'Allow exactly this', effect: 'It is recorded with your yes, and the package is merged. No other package may do the same' }, { id: 'another-way', text: 'Look for another way', effect: 'The next session takes it back and gets your words' }, STOP],
  growth: [{ id: 'allow', text: 'It is right', effect: 'The work goes on. You are asked again only if something more is added' }, { id: 'stop', text: 'Stop here', effect: 'What has begun is finished, and nothing new of this objective begins' }],
};

const folder = () => home('state', 'cards'), fileOf = id => path.join(folder(), `${id}.json`);
const idOf = (...parts) => `card-${sumOf(parts).slice(0, 12)}`;

// Writes a card, or returns the one that is there already. `key`: what it is about, for example the time of a stop.
function ask({ project, objective, package: name = null, key }, { about, reason, fact, contract = null, question, recommendation = OPTIONS[about][0].id, proof = [], costOfWaiting, blocks = [], ...more }) {
  const id = idOf(project, objective, name, about, key);
  if (fs.existsSync(fileOf(id))) return read(fileOf(id));
  const wrong = unfit({ reason, fact }, contract);
  if (wrong) throw new WzError(EXIT.refused, 'CARD_REFUSED', `This is no question for the owner: ${wrong}`, 'Take the recommendation, and record it as an assumption with its way back');
  const text = JSON.stringify({ schemaVersion: 1, id, project, objective, package: name, about, reason, fact, question, recommendation, options: OPTIONS[about], proof, costOfWaiting, withoutAnswer: 'nothing happens', blocks, at: new Date().toISOString(), ...more });
  const card = schemaCheck.parse('card', text, 'card');
  fs.mkdirSync(folder(), { recursive: true });
  createFile(fileOf(id), text);
  return card;
}
const read = file => schemaCheck.parse('card', fs.readFileSync(file, 'utf8'), file);

// All cards of a project, the oldest first, each with `answer`: { option, words, at } or null
function all(project, decisions) {
  let names;
  try { names = fs.readdirSync(folder()); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const cards = names.filter(n => /^card-[0-9a-f]{12}\.json$/.test(n)).map(n => read(path.join(folder(), n))).filter(c => c.project === project);
  const said = c => { const d = decisions.findLast(x => x.type === 'mandate' && x.by === 'owner' && x.details.card === c.id); return d ? { option: d.details.option, words: d.reason.trim() || null, at: d.at } : null; };
  return cards.map(c => ({ ...c, answer: said(c) })).sort((a, b) => a.at < b.at ? -1 : 1);
}

// The same answer to the same kind of question three times: then the mandate is what should change (section 3.5).
function habits(cards) {
  const counted = new Map();
  for (const c of cards) if (c.answer) { const key = `${c.objective} ${c.about} ${c.answer.option}`; counted.set(key, (counted.get(key) ?? 0) + 1); }
  return [...counted].filter(([, n]) => n >= 3).map(([key, times]) => { const [objective, about, option] = key.split(' '); return { objective, about, option, times }; });
}

function text(card) {
  return [
    `Card ${card.id}: ${card.objective}${card.package ? `, ${card.package}` : ''} (${card.reason}${card.fact ? `: ${card.fact}` : ''})`, `  ${card.question}`,
    ...card.proof.map(p => `  - ${p}`),
    ...card.options.map(o => `  ${o.id}: ${o.text}. ${o.effect}${o.id === card.recommendation ? ' (recommended)' : ''}`),
    `  While it waits: ${card.costOfWaiting}. Without an answer nothing happens`,
  ].join('\n');
}

// The option that the owner chose, or a refusal.
function chosen(card, option, words) {
  const wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, `wz objective --answer ${card.id} <${card.options.map(o => o.id).join('|')}> --reason "<your words>"`);
  if (!card.options.some(o => o.id === option)) throw wrong(`${card.id} has no option "${option ?? ''}"`);
  if (MEANS[option].words && !words?.trim()) throw wrong(`"${option}" needs your words, because the next session works with them`);
  return MEANS[option].decision;
}

module.exports = { REASONS, unfit, ask, all, habits, text, chosen };
