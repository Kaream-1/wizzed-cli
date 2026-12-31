'use strict';
// Planted cases for the engine that compares two descriptions of an interface (R6-29). The answer: each break that was found with its
// operation, and that a harmless addition was left alone.
const fs = require('fs'), path = require('path');
const levels = require('../../packs/api/levels.js');

const BOOK = { type: 'object', required: ['id', 'title'], properties: { id: { type: 'integer' }, title: { type: 'string' }, note: { type: 'string' } } };
const WISH = { type: 'object', required: ['book'], properties: { book: { type: 'integer' }, until: { type: 'string' } } };
const json = schema => ({ content: { 'application/json': { schema } } }), copy = x => JSON.parse(JSON.stringify(x));
const API = { openapi: '3.0.3', info: { title: 'Shelf', version: '1' }, paths: {
  '/books': { get: { parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: 'Books', ...json({ type: 'array', items: BOOK }) } } } },
  '/loans': { post: { requestBody: { required: true, ...json(WISH) }, responses: { 201: { description: 'Loan', ...json(WISH) } } } },
} };

const books = a => a.paths['/books'].get, answer = a => books(a).responses[200].content['application/json'].schema.items, wish = a => a.paths['/loans'].post.requestBody.content['application/json'].schema;
const BREAKS = {
  'a field of the answer is gone': ['/books', a => { answer(a).required = ['id']; delete answer(a).properties.title; }],
  'an optional field of the answer is gone': ['/books', a => { delete answer(a).properties.note; }],
  'a field of the answer has another type': ['/books', a => { answer(a).properties.id.type = 'string'; }],
  'a new field is demanded': ['/loans', a => { wish(a).required.push('until'); }],
  'a parameter is demanded now': ['/books', a => { books(a).parameters[0].required = true; }],
  'an operation is gone': ['/loans', a => { delete a.paths['/loans']; }],
};
const HARMLESS = a => { answer(a).properties.colour = { type: 'string' }; wish(a).properties.place = { type: 'string' }; a.paths['/members'] = copy(a.paths['/books']); };

function find(run, folder) {
  const write = (name, value) => { const file = path.join(folder, name); fs.writeFileSync(file, JSON.stringify(value)); return file; }, before = write('before.json', API);
  const look = change => { const now = copy(API); change(now); return JSON.parse(run(['breaking', before, write('now.json', now), ...levels.words(folder)]) || '[]') ?? []; };
  const found = Object.entries(BREAKS).filter(([, [at, change]]) => look(change).some(d => d.level >= 2 && d.path === at && d.operation && d.text)).map(([name]) => name);
  if (!look(HARMLESS).some(d => d.level >= 2)) found.push('new fields and a new operation are left alone');
  return found;
}

module.exports = { find };
