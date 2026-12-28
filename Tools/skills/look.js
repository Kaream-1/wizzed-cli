'use strict';
// Everything about the skills of a folder that can be seen without starting an agent (R3-01 to R3-05, R3-55, R3-56).
const fs = require('fs'), path = require('path');
const text = require('./text.js');
const { casesOf: casesIn, judge } = require('./judge.js');
const { matches, roots } = require('../../core/paths.js');
const schemaCheck = require('../../core/schema-check.js');
const { nameOf } = require('../../engines/licence-texts.js');
const { agents: AGENTS } = require('../../test/word-list.json');

const LINES = 200, TOKENS = 2000, CASES = 5, NOT = 2, ROUNDS = 3, CANDIDATES = 2;
const BLOCK = 'templates/agents-block.md'; // What Wizzed writes into the AGENTS.md of a project. WP2.16 brings it.
const MAY_ADAPT = ['MIT', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0']; // AR-10
const isLicence = file => /^(licen[cs]e|copying)/i.test(path.posix.basename(file));
const isSkill = file => /^skills\/[^/]+\/SKILL\.md$/.test(file);
const words = s => ` ${s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;

// { faults, notes, promises, counts }
function look(root) {
  const faults = [], notes = [], promises = [], at = file => path.join(root, file), has = file => fs.existsSync(at(file));
  const under = folder => has(folder) ? text.filesIn(at(folder)).map(f => `${folder}/${f}`) : [];
  // A file that cannot be read is one fault, and the rest is still looked at.
  const reading = (work, none) => { try { return work(); } catch (e) { if (e.code !== 'INVALID_FILE') throw e; faults.push(...e.errors.map(x => x.message)); return none; } };
  const files = under('skills'), names = [...new Set(files.filter(f => f.split('/').length > 2).map(f => f.split('/')[1]))];

  // One text for all agents, short, and without a promise that nothing keeps.
  for (const file of files) [file, ...fs.readFileSync(at(file), 'utf8').split('\n')].forEach((line, i) => {
    for (const w of AGENTS) if (words(line).includes(` ${w} `)) faults.push(`${file}:${i}: names the agent "${w}" (R3-01)`);
  });
  let signs = 0;
  for (const name of names) {
    const file = `skills/${name}/SKILL.md`;
    if (!has(file)) { faults.push(`skills/${name}: has no SKILL.md`); continue; }
    const source = fs.readFileSync(at(file), 'utf8'), { fields, faults: wrong } = text.parts(source), length = source.replace(/\n$/, '').split('\n').length;
    faults.push(...wrong.map(w => `${file}: ${w}`));
    if (length >= LINES) faults.push(`${file}: has ${length} lines, but must stay under ${LINES} (R3-02)`);
    if (fields.name !== name) faults.push(`${file}: its name must be "${name}", like its folder, not ${JSON.stringify(fields.name ?? null)}`);
    if (!fields.description || [...fields.description].length > 1024) faults.push(`${file}: needs a description of at most 1024 signs`);
    signs += [...fields.description ?? ''].length;
  }
  for (const file of files.filter(f => /\.md$/i.test(f) && !isLicence(f))) {
    const { fields, body, bodyLine } = text.parts(fs.readFileSync(at(file), 'utf8'));
    for (const p of [...text.promises(fields.description ?? '', 1), ...text.promises(body, bodyLine)]) {
      promises.push({ file, ...p });
      if (!p.named) faults.push(`${file}:${p.line}: says "must" but names no command or check that keeps it: ${JSON.stringify(p.text)} (R3-03)`);
    }
  }
  if (has(BLOCK)) signs += [...fs.readFileSync(at(BLOCK), 'utf8')].length;
  const tokens = Math.ceil(signs / 4);
  if (tokens >= TOKENS) faults.push(`the descriptions of all skills and ${BLOCK} have about ${tokens} tokens, but must stay under ${TOKENS} (R3-02)`);

  // Its cases. They lie outside skills/, so that no session finds the answers beside the skill.
  const casesOf = new Map();
  for (const name of names) {
    const folder = `test/skills/${name}`, file = `${folder}/cases.json`;
    if (!has(file)) { faults.push(`skills/${name}: has no cases in ${file} (R3-04)`); continue; }
    const cases = reading(() => text.read('cases', at(file), file).cases, null), not = cases?.filter(c => !c.starts).length;
    if (!cases) continue;
    casesOf.set(name, cases);
    if (cases.length < CASES) faults.push(`${file}: has ${cases.length} cases, but needs ${CASES} (R3-04)`);
    if (not < NOT) faults.push(`${file}: has ${not} cases where the skill must not start, but needs ${NOT} (R3-04)`);
    for (const c of cases) {
      if (c.starts && !c.checks.length) faults.push(`${file}: ${c.id} has nothing that tells whether the skill helped (R3-04)`);
      if (c.start && !has(`${folder}/start/${c.start}`)) faults.push(`${file}: ${c.id} starts in ${folder}/start/${c.start}, which does not exist (R3-04)`);
      for (const w of c.checks.flatMap(k => k.run ?? [])) if (w.startsWith('{cases}/') && !has(w.replace('{cases}', folder))) faults.push(`${file}: ${c.id} uses ${w}, which does not exist (R3-04)`);
    }
  }

  // Where each text comes from.
  const origins = has('skills/origins.json') ? reading(() => text.read('origins', at('skills/origins.json'), 'skills/origins.json').skills, null) : [];
  const parts = has('third-party.json') ? reading(() => schemaCheck.parse('third-party', fs.readFileSync(at('third-party.json'), 'utf8'), 'third-party.json').parts, null) : [];
  // Only the folders that the entries name are read, not the whole repository.
  const all = [...new Set([...files, ...roots((parts ?? []).flatMap(p => p.paths)).flatMap(p => has(p) && fs.statSync(at(p)).isFile() ? [p] : p === '' ? text.filesIn(root) : under(p))])];
  const filesOf = part => all.filter(f => part.paths.some(p => matches(p, f)));
  for (const p of parts ?? []) {
    const own = `third-party.json: "${p.name}"`, mine = filesOf(p), licences = mine.filter(isLicence), borrowed = mine.filter(f => !isLicence(f));
    for (const x of p.paths) if (!all.some(f => matches(x, f))) faults.push(`${own}: no file fits its path ${x} (R3-56)`);
    if (!borrowed.some(f => f.startsWith('skills/'))) continue; // Copied parts of other kinds have their own check, wz.intake.
    if (!p.source) faults.push(`${own}: its address is missing (R3-56)`);
    if (!/^[0-9a-f]{40}$/.test(p.version ?? '')) faults.push(`${own}: its version must be a whole commit (R3-56)`);
    if (!MAY_ADAPT.includes(p.licence)) faults.push(`${own}: a text under ${p.licence ?? 'an unknown licence'} may not come in, only under ${MAY_ADAPT.join(', ')} (R3-56, AR-10)`);
    for (const f of borrowed) {
      const beside = licences.filter(l => f.startsWith(`${path.posix.dirname(l)}/`));
      if (!beside.length) faults.push(`${own}: no licence text lies beside ${f} and stands in its paths (R3-56)`);
    }
    for (const l of licences) { const found = nameOf(fs.readFileSync(at(l), 'utf8')); if (found !== p.licence) faults.push(`${own}: ${l} is ${found ? `the text of ${found}` : 'no licence text that we know'}, not of ${p.licence} (R3-56)`); }
  }
  if (origins && parts) {
    const known = new Map(origins.map(o => [o.path, o]));
    for (const name of names) if (has(`skills/${name}/SKILL.md`) && !known.has(`skills/${name}/SKILL.md`)) faults.push(`skills/${name}/SKILL.md: skills/origins.json does not say whether its text is our own (R3-56)`);
    for (const p of parts) for (const f of filesOf(p)) if (f.startsWith('skills/') && !isLicence(f) && !known.get(f)?.thirdParty.includes(p.name)) faults.push(`${f}: comes from "${p.name}", but skills/origins.json does not say so (R3-56)`);
    for (const o of origins) {
      const own = `skills/origins.json: ${o.path}`;
      if (!has(o.path)) { faults.push(`${own}: this file does not exist (R3-56)`); continue; }
      if (o.origin === 'own' && o.thirdParty.length) faults.push(`${own}: is called our own, but names ${o.thirdParty.join(', ')} (R3-56)`);
      if (o.origin !== 'own' && !o.thirdParty.length) faults.push(`${own}: is borrowed, but names no entry of third-party.json (R3-56)`);
      for (const t of o.thirdParty) {
        const part = parts.filter(p => p.name === t);
        if (!part.length) faults.push(`${own}: "${t}" has no entry in third-party.json (R3-56)`);
        else if (!part.some(p => filesOf(p).includes(o.path))) faults.push(`${own}: the entry "${t}" of third-party.json does not name this file (R3-56)`);
      }
      if (isSkill(o.path)) compared(o, own);
    }
  }

  // What the first comparison showed, taken from its record and not from what somebody wrote about it (R3-55, R3-05).
  function compared(o, own) {
    const name = o.path.split('/')[1], tried = o.compared.filter(c => c.result !== 'not run');
    if (!tried.length && !o.searched.length) faults.push(`${own}: compares nothing and does not say where was searched (R3-55)`);
    if (!o.record) return faults.push(`${own}: names no record of the test frame (R3-55)`);
    // A skill with two ways of working may have a second record: each holds some of the cases and its own candidates, and is judged alone.
    const records = [o.record, ...(o.secondRecord ? [o.secondRecord] : [])], cases = casesOf.get(name);
    if (records.some(r => !r.startsWith(`test/skills/${name}/`))) return faults.push(`${own}: its record belongs to another skill (R3-55)`);
    const trials = records.map(r => reading(() => text.read('trial', at(r), r), null));
    if (trials.includes(null) || !cases) return;
    const covered = trials.flatMap(t => casesIn(t, cases).map(c => c.id)), candidates = trials.flatMap(t => t.texts.filter(x => x.kind === 'candidate').map(x => x.name));
    for (const c of cases) if (!covered.includes(c.id)) faults.push(`${own}: no record holds the case ${c.id} (R3-05)`);
    if (new Set(covered).size < covered.length) faults.push(`${own}: its two records hold the same case, so nobody knows which one counts (R3-05)`);
    if (tried.length > CANDIDATES * records.length) faults.push(`${own}: compares ${tried.length} texts, at most ${CANDIDATES} for each record (R3-55)`);
    for (const c of tried) if (!candidates.includes(c.name)) faults.push(`${own}: "${c.name}" does not stand in the record (R3-55)`);
    trials.forEach((trial, i) => shown(o, own, records[i], trial, cases));
  }
  function shown(o, own, record, trial, cases) {
    const name = o.path.split('/')[1];
    if (trial.casesSha256 !== text.casesSum(at(`test/skills/${name}`))) return faults.push(`${record}: the cases changed after it, so it proves nothing about them (R3-05)`);
    const said = judge(trial, cases);
    if (trial.rounds < ROUNDS || said.missing.length) return faults.push(`${record}: is not complete: ${ROUNDS} rounds of all cases are needed${said.missing.length ? `, missing are ${said.missing.slice(0, 3).join('; ')}` : ''} (R3-05)`);
    if (!said.texts.skill || !said.texts.without) return faults.push(`${record}: must hold runs with the skill and without any (R3-05)`);
    faults.push(...said.texts.skill.failed.map(f => `${o.path}: does not pass ${f} (R3-04)`));
    if (!said.keep) faults.push(`${o.path}: is no better than no skill and prevents no named risk, so it is removed (R3-05)`);
    const candidates = trial.texts.filter(x => x.kind === 'candidate');
    if (candidates.length > CANDIDATES) faults.push(`${record}: compares ${candidates.length} texts, at most ${CANDIDATES} (R3-55)`);
    for (const c of candidates) {
      const written = o.compared.find(x => x.name === c.name);
      if (!written) faults.push(`${own}: does not name "${c.name}", which was compared (R3-55)`);
      else if (written.commit !== c.commit || written.result !== said.against[c.name].result) faults.push(`${own}: says "${c.name}" ${written.commit.slice(0, 7)} was ${written.result}, but the record says ${c.commit?.slice(0, 7)} was ${said.against[c.name].result} (R3-55)`);
    }
    for (const better of said.betterThanSkill) faults.push(`${o.path}: "${better}" was better in the same cases and is not used (R3-55)`);
    if (trial.texts.find(x => x.name === 'skill').sha256 !== text.sumOf(at(`skills/${name}`))) notes.push(`${o.path}: changed after its last trial; the result is that of the older text`);
  }
  return { faults, notes, promises, counts: { skills: names.length, tokens, borrowed: origins?.filter(o => o.origin !== 'own').length ?? 0 } };
}
module.exports = { look };
