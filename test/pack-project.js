'use strict';
// Packs for tests: `pack(id, more)` is a valid pack.json, `write(folder, pack, …)` puts it with its skill into a project, `component` and
// `finding` make valid entries. `readable` reads a pack like wz and returns its faults as texts.
const fs = require('fs'), path = require('path');
const packs = require('../core/packs.js');

const prints = text => [process.execPath, '-e', `console.log(${JSON.stringify(text)})`];
const pack = (id, more) => ({
  schemaVersion: 1, id, type: 'technology', appliesTo: ['example'],
  versions: { tested: '3.2', range: '>=3.0 <4', probe: prints('tool 3.1.4'), match: '^tool (\\S+)$' },
  sources: [{ url: 'https://example.invalid/docs', platformId: null, licence: 'MIT', read: '2026-12-23', official: true }],
  licence: 'own text', needs: {}, standardFor: [], checks: [], riskRules: [], weakenedTestMarkers: [], engines: [], level: 1,
  proof: [{ project: 'example', commit: 'abc', result: 'example passed' }], qualifiedPerson: null, ...more,
});
const practice = (id, more) => pack(id, { type: 'practice', versions: null, sources: [], proof: [], ...more });
const skill = id => `---\nname: ${id}\ndescription: Knows the example.\n---\n# Example\n`;

function write(folder, value, { id = value.id, text = skill(id) } = {}) {
  const at = path.join(folder, packs.FOLDER, id);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'pack.json'), typeof value === 'string' ? value : JSON.stringify(value));
  if (text !== null) fs.writeFileSync(path.join(at, 'SKILL.md'), text);
}
function readable(value, { id = value.id, text = skill(id) } = {}) {
  try { packs.parse(JSON.stringify(value), 'pack.json', { id, skill: text }); return []; } catch (e) { if (e.code !== 'INVALID_FILE') throw e; return e.errors.map(x => x.message.replace('pack.json: ', '')); }
}
const component = (id, more) => ({ id, path: id, kind: 'part', runsOn: [], packs: [], familiar: true, traits: [], ...more });
const finding = (id, more) => ({
  schemaVersion: 1, id, status: 'confirmed', statement: 'The tool writes UTF-8.', notFound: false, evidence: [], target: { name: 'tool', version: '3.1', identity: 'abc' },
  method: 'Started it and read its output', searchComplete: false, limits: 'Tried on one system', by: 'one', at: '2026-12-27', ...more,
});

module.exports = { prints, pack, practice, skill, write, readable, component, finding };
