'use strict';
// Reads deno.lock, because OSV-Scanner cannot (docs/adr/0008). When a released version of it can, this file is no longer needed.
// The forms 2 to 5 were compared with files that Deno 1.36, 1.46, 2.0 and 2.9 wrote. What is not understood is a fault, never left out.
const path = require('path');

const isList = file => path.posix.basename(file) === 'deno.lock';
const FORMS = ['2', '3', '4', '5'];
const NAME = String.raw`@[^/@]+/[^/@]+|[^/@]+`;
const group = (o, name) => {
  if (o === undefined) return {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(`"${name}" has an unknown form`);
  return o;
};

// name@1.0.0, and in npm behind it the parts that it was put together with: name@1.0.0_other@2.0.0
function parts(entries, kind) {
  return Object.entries(entries).map(([key, about]) => {
    const [, name, version] = key.match(new RegExp(`^(${NAME})@([^_/@\\s]+)(?:_.*)?$`)) ?? [];
    if (!name) throw new Error(`the part ${JSON.stringify(key.slice(0, 80))} has an unknown form`);
    return { kind, name, version, address: typeof about?.tarball === 'string' ? about.tarball : null };
  });
}

// Code that is imported from an address. All files up to a version in the address are one part: deno.land/std@0.200.0/…. Without one each
// file is a part, and its checksum stands for the version. Only host and path: an address can hold a password.
function imported(remote) {
  return Object.entries(remote).map(([address, sum]) => {
    if (!URL.canParse(address)) throw new Error('an address has an unknown form');
    const { host, pathname } = new URL(address), [, name, version] = `${host}${pathname}`.match(/^(.*?[^/])@([^/]+)/) ?? [];
    return { kind: '', name: name ?? `${host}${pathname}`, version: version ?? String(sum).slice(0, 12), address: null };
  });
}

const once = all => [...new Map(all.map(p => [[p.kind, p.name, p.version, p.address].join('\0'), p])).values()];

// { npm, others: parts of JSR and code from addresses, wanted: names in the settings of the project, asked: every name that something asks for }
function read(text) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('it is no whole JSON'); }
  group(j ?? null, 'the list');
  // The first form has only addresses.
  if (j.version === undefined && Object.keys(j).every(k => URL.canParse(k))) j = { version: '2', remote: j };
  const form = String(j.version);
  if (!FORMS.includes(form)) throw new Error(`its form is not known: ${form.slice(0, 20)}`);
  const all = form === '3' ? group(j.packages, 'packages') : j, npm = form === '2' ? group(j.npm, 'npm').packages : all.npm, specifiers = form === '2' ? j.npm?.specifiers : all.specifiers;
  const settings = w => [w?.dependencies, w?.packageJson?.dependencies].flatMap(d => Array.isArray(d) ? d : []), project = j.workspace;
  const names = list => list.map(s => String(s).match(new RegExp(`^(?:(?:npm|jsr):)?/?(${NAME})`))?.[1]).filter(Boolean);
  return {
    npm: once(parts(group(npm, 'npm'), 'npm')), others: once([...parts(group(all.jsr, 'jsr'), 'JSR'), ...imported(group(j.remote, 'remote'))]),
    wanted: names([project, ...Object.values(project?.members ?? {})].flatMap(settings)), asked: names(Object.keys(group(specifiers, 'specifiers'))),
  };
}

module.exports = { isList, read };
