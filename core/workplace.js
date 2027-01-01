'use strict';
// The file from which the isolated place of a project is built (R4-25): a container file whose base images are named by checksum. It and every file that
// it builds from count as they are on the target branch, and are protected. What it cannot say safely is refused, never guessed.
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { git, fileAt } = require('./git.js');
const { matches } = require('./paths.js');

// The instructions, one a line, without comments and with their here-documents left out.
function instructions(text) {
  const found = [], lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(#|$)/.test(lines[i])) continue;
    let one = lines[i];
    while (/\\\s*$/.test(one) && i + 1 < lines.length) { one = one.replace(/\\\s*$/, ' '); i++; if (!/^\s*#/.test(lines[i])) one += lines[i]; else one += '\\'; }
    for (const [, , word] of one.matchAll(/<<-?(["']?)([A-Za-z_]\w*)\1/g)) while (i + 1 < lines.length && lines[++i].trim() !== word);
    const [, name, rest] = one.trim().match(/^(\S+)\s*([\s\S]*)$/);
    found.push({ name: name.toUpperCase(), rest: rest.trim() });
  }
  return found;
}

// { bases, sources, faults }. `sources`: the files of the project that it copies, as patterns.
function read(text) {
  const bases = [], sources = new Set(), faults = [], stages = new Set();
  for (const { name, rest } of instructions(text)) {
    if (name === 'FROM') {
      const [image, as, stage] = rest.split(/\s+/).filter(w => !w.startsWith('--'));
      if (!stages.has(image?.toLowerCase())) { bases.push(image); if (!/@sha256:[0-9a-f]{64}$/.test(image ?? '')) faults.push(`its base image "${image}" is not named by checksum (@sha256:…)`); }
      if (/^as$/i.test(as ?? '') && stage) stages.add(stage.toLowerCase());
    } else if (name === 'COPY' || name === 'ADD') {
      const words = rest.startsWith('[') ? (() => { try { return JSON.parse(rest); } catch { return []; } })() : rest.split(/\s+/), options = words.filter(w => w.startsWith('--')), names = words.filter(w => !w.startsWith('--')), from = options.find(o => o.startsWith('--from='))?.slice(7);
      if (from) { if (!stages.has(from.toLowerCase()) && !/^\d+$/.test(from) && !/@sha256:[0-9a-f]{64}$/.test(from)) faults.push(`it copies from the image "${from}", which is not named by checksum`); continue; }
      for (const one of names.slice(0, -1)) {
        if (one.startsWith('<<')) continue;
        if (/^[a-z+]+:\/\/|^git@/i.test(one)) { if (!options.some(o => /^--checksum=sha256:[0-9a-f]{64}$/.test(o))) faults.push(`it fetches "${one}" without a checksum`); continue; }
        const place = path.posix.normalize(one.replace(/^\/+/, '')).replace(/\/$/, '');
        if (/\$/.test(one) || place.startsWith('..')) faults.push(`it copies "${one}", and which file that is cannot be said`);
        else if (place === '.') faults.push('it copies the whole project. Name the files that it builds from');
        else { sources.add(place); sources.add(`${place}/**`); }
      }
    } else if (name === 'RUN' && /--mount=\S*type=(secret|ssh)/.test(rest)) faults.push('it asks for a secret or a key. The file holds no sign-in, and gets none');
  }
  if (!bases.length) faults.push('it names no base image');
  return { bases, sources: [...sources], faults };
}

const missing = (message, hint = null) => new WzError(EXIT.refused, 'WORKPLACE_NOT_BUILT', message, hint);

// The workplace of a profile as it is on the target branch: null if it names none, else { file, sources, files: [{ path, blob }], sha256 }
async function of(root, { profile, target }) {
  const { workplace: file } = profile;
  if (!file) return null;
  const text = await fileAt(root, target.commit, file);
  if (text === null) throw missing(`The workplace file ${file} is not on ${target.branch}`, 'Without it no work starts by itself in this project');
  const { bases, sources, faults } = read(text);
  if (faults.length) throw missing(`The workplace file ${file} cannot be used: ${faults.join('; ')}`);
  const { stdout } = await git(['ls-tree', '-r', '-z', '--full-tree', target.commit], { cwd: root });
  const files = stdout.split('\0').filter(Boolean).map(l => { const [head, name] = l.split('\t'), [mode, type, blob] = head.split(' '); return { path: name, mode, type, blob }; }).filter(f => f.path === file || sources.some(s => matches(s, f.path)));
  const odd = files.find(f => f.type !== 'blob' || f.mode === '120000');
  if (odd) throw missing(`The workplace builds from ${odd.path}, which is a link`);
  return { file, bases, sources, files, sha256: createHash('sha256').update(files.map(f => `${f.mode} ${f.blob} ${f.path}\n`).join('')).update(file).digest('hex') };
}

// What a change may not touch without a named reviewer: the file, and what the version on the target branch builds from.
async function protectedPaths(root, { profile, target }) {
  if (!profile.workplace) return [];
  const text = await fileAt(root, target.commit, profile.workplace);
  return [profile.workplace, ...(text === null ? [] : read(text).sources)];
}

// Writes these files, and nothing else of the project, into `folder`.
async function put(root, { files }, folder) {
  for (const f of files) {
    const place = path.join(folder, f.path);
    fs.mkdirSync(path.dirname(place), { recursive: true });
    fs.writeFileSync(place, (await git(['cat-file', 'blob', f.blob], { cwd: root, binary: true })).stdout, { mode: f.mode === '100755' ? 0o755 : 0o644 });
  }
}

module.exports = { read, of, put, protectedPaths, missing };
