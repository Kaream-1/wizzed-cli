'use strict';
// A folder with one good skill, "tidy": its text, five cases, a complete record of the stand-in, and where the text comes from.
const fs = require('fs'), path = require('path');
const { root: wizzed, tempFolder } = require('./helpers.js');
const { casesSum, sumOf } = require('../Tools/skills/text.js');
const { look } = require('../Tools/skills/look.js');

const COMMIT = 'a'.repeat(40), RECORD = 'test/skills/tidy/trials/first.json';
const skill = (name, body = '- write list.txt: sorted', description = 'Sorts a list. Use it when asked to tidy a folder.') => `---\nname: ${name}\ndescription: ${description}\n---\n# ${name}\n${body}\n`;
const wrote = { id: 'sorted', run: [process.execPath, '-e', "process.exit(require('fs').existsSync('list.txt') ? 0 : 1)"] };
const one = (id, prompt, starts, checks = []) => ({ id, starts, prompt, start: null, commands: [], seconds: 60, checks });
const CASES = [one('plain', 'tidy this', true, [wrote]), one('polite', 'please tidy this', true, [wrote]), one('answer', 'tidy and tell me', true, [{ id: 'said', answer: '^tidied' }]), one('other', 'count this', false), one('close', 'explain the folder', false, [{ id: 'said', answer: 'done' }])];

// A record in which each text behaves as `held` says: 'good' meets everything, 'bad' only what happens without a skill as well.
function trial(root, texts, more = {}) {
  const cases = JSON.parse(fs.readFileSync(path.join(root, 'test/skills/tidy/cases.json'), 'utf8')).cases;
  return {
    schemaVersion: 1, skill: 'tidy', agent: 'stand-in', agentVersion: '1', model: null, casesSha256: casesSum(path.join(root, 'test/skills/tidy')), rounds: 3,
    texts: texts.map(({ name, kind = name }) => ({ name, kind, commit: kind === 'candidate' ? COMMIT : null, sha256: kind === 'without' ? null : kind === 'skill' ? sumOf(path.join(root, 'skills/tidy')) : 'b'.repeat(64) })),
    runs: texts.flatMap(({ name, held }) => [1, 2, 3].flatMap(round => cases.map(c => ({
      text: name, case: c.id, round, ended: 'normal', started: name !== 'without' && c.starts, met: Object.fromEntries(c.checks.map(k => [k.id, held === 'good' || !c.starts])), usage: null, seconds: 1, at: '2026-12-25T00:00:00.000Z',
    })))), ...more,
  };
}

// { root, put(file, text or value), change(file, value => …), faults() }
function project(t) {
  const root = tempFolder(t), at = file => path.join(root, file);
  const put = (file, value) => { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), typeof value === 'string' ? value : JSON.stringify(value)); };
  const change = (file, work) => { const v = JSON.parse(fs.readFileSync(at(file), 'utf8')); put(file, work(v) ?? v); };
  put('skills/tidy/SKILL.md', skill('tidy'));
  put('test/skills/tidy/cases.json', { schemaVersion: 1, cases: CASES });
  const p = {
    root, put, change, faults: () => look(root).faults, notes: () => look(root).notes,
    record: (texts, more) => put(RECORD, trial(root, texts, more)),
    origin: work => change('skills/origins.json', v => { work(v.skills[0]); }),
  };
  p.record([{ name: 'without', held: 'bad' }, { name: 'skill', held: 'good' }]);
  put('skills/origins.json', { schemaVersion: 1, skills: [{ path: 'skills/tidy/SKILL.md', origin: 'own', thirdParty: [], compared: [], searched: ['the collection X at commit Y'], record: RECORD, date: '2026-12-25' }] });
  return p;
}
const licence = name => fs.readFileSync(path.join(wizzed, 'engines', 'licences', name), 'utf8');

module.exports = { project, skill, trial, licence, COMMIT, RECORD, CASES };
