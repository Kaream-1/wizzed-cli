'use strict';
// The start skill "wizzed": one small file in the folder from which an agent loads its skills for all projects (R3-57). The installer puts
// it there, the doctor looks at it. It replaces only what it placed itself, and touches nothing else in that folder.
const fs = require('fs'), os = require('os'), path = require('path');
const { hash } = require('crypto');
const adapters = require('./adapters.js');
const { startFile } = require('./guide.js');
const { replaceFile } = require('./files.js');

const NAME = 'wizzed', FILE = 'SKILL.md';
const lines = text => text.replaceAll('\r\n', '\n');
// The mark holds the checksum of the text above it, so a file that somebody changed is no longer ours.
const MARK = /\n<!-- Placed by the installer of Wizzed\. It is replaced only while it is unchanged\. sha256 ([0-9a-f]{64}) -->\n$/;
const marked = text => `${text}\n<!-- Placed by the installer of Wizzed. It is replaced only while it is unchanged. sha256 ${hash('sha256', text)} -->\n`;

// What a release would place, or null if it has no start skill.
function textOf(release) {
  try { return marked(lines(fs.readFileSync(path.join(release, 'skills', NAME, FILE), 'utf8')).trimEnd().replaceAll('{wz}', () => `"${startFile()}"`) + '\n'); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

// Where each agent looks for skills of all projects. An agent without its folder is not on this device.
const folderOf = (adapter, env) => path.join(adapter.startSkillFolder?.(env) ?? adapter.manifest.startSkillPath.replace(/^~(?=\/)/, () => os.homedir()), NAME);
const places = env => adapters.list().map(a => ({ agent: a.id, folder: folderOf(a, env) })).filter(p => fs.existsSync(path.dirname(path.dirname(p.folder))));

const info = place => { try { return fs.lstatSync(place); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
// "absent", "ours" or "foreign": not placed by the installer, or changed since. A link counts as foreign, wherever it leads.
function lookAt(folder) {
  const at = info(folder), file = path.join(folder, FILE), is = at?.isDirectory() ? info(file) : null;
  if (!at || (at.isDirectory() && !fs.readdirSync(folder).length)) return { state: 'absent', text: null };
  if (!is?.isFile()) return { state: 'foreign', text: null };
  const text = lines(fs.readFileSync(file, 'utf8')), sum = text.match(MARK)?.[1];
  return { state: sum === hash('sha256', text.replace(MARK, '')) ? 'ours' : 'foreign', text };
}

const foreign = ({ agent, folder }) => ({ code: 'START_SKILL_FOREIGN', message: `${folder} was not placed by the installer, or was changed by hand. It stays as it is, so the agent "${agent}" does not find this Wizzed by its name`, hint: 'If you do not need it, rename that folder and start the installer again' });

// Puts the start skill of a release into its places. A release without one, or null, takes back only what the installer placed.
// { skills: [{ agent, file, state }], warnings }. state: "placed", "kept", "removed", "none", "foreign" or "failed"
function place(release, env = process.env) {
  const wanted = release === null ? null : textOf(release), skills = [], warnings = [];
  for (const p of places(env)) {
    const file = path.join(p.folder, FILE), done = state => skills.push({ agent: p.agent, file, state });
    try {
      const { state, text } = lookAt(p.folder);
      if (state === 'foreign') { done('foreign'); warnings.push(foreign(p)); }
      else if (wanted === null) {
        if (state === 'ours') { fs.rmSync(file); if (!fs.readdirSync(p.folder).length) fs.rmdirSync(p.folder); }
        done(state === 'ours' ? 'removed' : 'none');
      } else if (text === wanted) done('kept');
      else { replaceFile(file, wanted); done('placed'); }
    } catch (e) {
      done('failed');
      warnings.push({ code: 'START_SKILL_FAILED', message: `${file} could not be written: ${e.message}`, hint: 'Wizzed itself is installed. Make the folder writable and start the installer again' });
    }
  }
  return { skills, warnings };
}

// For the doctor: the agents that would not find this release by its name.
function look(release, env = process.env) {
  const wanted = textOf(release);
  return places(env).flatMap(p => {
    const { state, text } = lookAt(p.folder);
    if (state === 'foreign') return [foreign(p)];
    return text === wanted ? [] : [{ code: 'START_SKILL_MISSING', message: `The agent "${p.agent}" ${text === null ? 'does not find Wizzed by its name' : 'has the start skill of another release'}`, hint: 'Start the installer again: wz-install' }];
  });
}

module.exports = { NAME, place, look };
