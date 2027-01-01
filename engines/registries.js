'use strict';
// What the registries say about one part: when it was published, its licence, whether somebody still cares for it. Asked is only the
// registry that the project gets the part from anyway, and for old parts the place of their code. Each question tells the one that is
// asked the name of the part (docs/adr/0011). `core/` knows none of these names.
const { entries } = require('../install/unpack.js');
const { semver, python } = require('./versions.js');

const LIMIT = 60_000, LARGEST = 30 * 1024 * 1024, GROWS_TO = 300 * 1024 * 1024;

async function ask(url, { signal, headers = {} } = {}) {
  const until = AbortSignal.timeout(LIMIT);
  return fetch(url, { signal: signal ? AbortSignal.any([signal, until]) : until, headers: { 'user-agent': 'wz', ...headers } });
}
// null: the registry does not have it. Everything else that is not an answer is a fault.
async function json(url, options) {
  const r = await ask(url, options);
  if (r.status === 404 || r.status === 410) { await r.body?.cancel(); return null; }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`${new URL(url).host} answered ${r.status}`); }
  return r.json();
}

const oldest = times => { const all = times.map(t => Date.parse(t)).filter(Number.isFinite); return all.length ? new Date(Math.min(...all)).toISOString() : null; };
const newest = times => { const all = times.map(t => Date.parse(t)).filter(Number.isFinite); return all.length ? new Date(Math.max(...all)).toISOString() : null; };
const time = t => newest([t]);

// The newest earlier version that carried the registry's proof of origin, if this one lost it, or null. `all`: [{ version, at, proof }].
// Earlier in order and in time: a repair of an old line does not follow the new line, and a proof that began later was not lost. A version
// that is only tried out says nothing about a finished one. If versions without a proof have been offered for SETTLED days, its makers
// publish in another way now.
const SETTLED = 90;
// This version, and those before it in order and in time, the newest first; or null.
function history(all, version, form) {
  const mine = form.read(version), read = all.flatMap(v => { const r = form.read(v.version); return r ? [{ ...v, ...r, at: Date.parse(v.at) }] : []; });
  const me = mine && read.find(v => !form.compare(v.key, mine.key));
  return me ? { me, before: read.filter(v => (me.early || !v.early) && form.compare(v.key, me.key) < 0 && !(v.at >= me.at)).sort((a, b) => form.compare(b.key, a.key)) } : null;
}
function lostProof(all, version, form) {
  const { me, before } = history(all, version, form) ?? {};
  if (!me || me.proof) return null;
  const last = before.findIndex(v => v.proof);
  return last < 0 || before.slice(0, last).some(v => me.at - v.at > SETTLED * 24 * 60 * 60 * 1000) ? null : before[last].version;
}
// { version, from, to } if the proof names another place of the code than that of the newest version before it that has one, or null.
// `placeOf(proof)` asks the registry. The engine verifies the proof of this version, not that of the one before.
async function movedProof(all, version, form, placeOf) {
  const { me, before } = history(all, version, form) ?? {}, last = me?.proof && before.find(v => v.proof);
  if (!last) return null;
  const [to, from] = await Promise.all([me, last].map(v => placeOf(v.proof)));
  return from && to && from.toLowerCase() !== to.toLowerCase() ? { version: last.version, from, to } : null;
}
// The place of the code that a proof names, without the way in which it is written down; null if it names none that is understood.
const bare = place => typeof place === 'string' ? place.replace(/^git\+/, '').replace(/^(https:\/\/[^@]*)@.*$/, '$1').replace(/(\.git)?\/?$/, '') || null : null;
function placeInNpm(answer) {
  const found = answer?.attestations?.find(a => a.predicateType?.startsWith('https://slsa.dev/provenance/'))?.bundle?.dsseEnvelope?.payload;
  if (!found) return null;
  let said; try { said = JSON.parse(Buffer.from(found, 'base64').toString('utf8')).predicate; } catch { return null; }
  const outside = said?.buildDefinition?.externalParameters;
  return bare(outside?.workflow?.repository ?? outside?.source ?? said?.invocation?.configSource?.uri);
}
// The proofs of one version, for the engine that verifies them: [{ kind, name, sum, place, proof }], with the name and checksum of the file
// that each has to be about, and the place of the code that it claims.
const ofNpm = (name, version, integrity, answer) => [{ kind: 'npm', name: `pkg:npm/${name}@${version}`, sum: Buffer.from(/(?:^| )sha512-(\S+)/.exec(integrity ?? '')?.[1] ?? '', 'base64').toString('hex'), place: placeInNpm(answer),
  proof: answer && { attestations: (answer.attestations ?? []).filter(a => a.predicateType?.startsWith('https://slsa.dev/provenance/')) } }];
const FILES = 5; // A Python version can have a hundred files. The newest count: one can be added to an old version.
const once = f => { const had = new Map(); return x => { if (!had.has(x)) had.set(x, f(x)); return had.get(x); }; };
const placeInPyPI = answer => { const p = answer?.attestation_bundles?.[0]?.publisher, place = p?.repository ?? p?.email; return p?.kind && place ? `${p.kind} ${place}` : null; };

// The versions of a Python part out of its files. One has the proof if each of its files has it: a file can be added later.
function versionsOf(files) {
  const of = f => /\.(whl|egg)$/.test(f) ? f.split('-')[1] : /-([^-]+)\.(?:tar\.\w+|tgz|zip)$/.exec(f)?.[1];
  return [...Map.groupBy(files.filter(f => of(f.filename)), f => of(f.filename))].map(([version, own]) => ({ version, at: own.map(f => f['upload-time']).sort()[0],
    // The newest file counts for the place.
    proof: own.every(f => f.provenance) && own.toSorted((a, b) => a['upload-time'] < b['upload-time'] ? 1 : -1)[0].provenance }));
}
const slashes = name => name.split('/').map(encodeURIComponent).join('/');

// Names of licences that are not SPDX, as registries give them. "BSD" alone says too little and stays as it is.
const NAMES = {
  'mit license': 'MIT', 'the mit license': 'MIT', 'the mit license (mit)': 'MIT', 'apache 2.0': 'Apache-2.0', 'apache 2': 'Apache-2.0', 'apache license 2.0': 'Apache-2.0', 'apache license, version 2.0': 'Apache-2.0',
  'apache software license': 'Apache-2.0', 'bsd 3-clause': 'BSD-3-Clause', 'bsd 2-clause': 'BSD-2-Clause', '3-clause bsd license': 'BSD-3-Clause', 'isc license': 'ISC', 'isc license (iscl)': 'ISC',
  'mozilla public license 2.0 (mpl 2.0)': 'MPL-2.0', 'python software foundation license': 'PSF-2.0', 'the unlicense (unlicense)': 'Unlicense',
};
const named = text => { const t = text?.trim(); return t ? NAMES[t.toLowerCase()] ?? t : null; };
const wait = ms => new Promise(r => setTimeout(r, ms));
let crates = Promise.resolve(); // Its rule: one question a second.

// Per kind: `hosts` from which its parts normally come, and `look(name, version, options)` →
// { source, publishedAt, changedAt: the newest release of any version, firstAt: the oldest, proofBefore, proofMoved: see lostProof and movedProof, proofs: see ofNpm; these four only where it was tried with real parts, licence, unmaintained: why or null, scripts, repository, archive: { url, kind } } or null
const KINDS = {
  npm: {
    hosts: ['registry.npmjs.org', 'registry.yarnpkg.com'],
    async look(name, version, options) {
      const all = await json(`https://registry.npmjs.org/${name.replace('/', '%2f')}`, options), v = all?.versions?.[version];
      if (!v) return null;
      const old = [v.license ?? v.licenses].flat().map(l => typeof l === 'string' ? l : l?.type).filter(Boolean);
      // The address is made here: one that the answer names could lead to somebody else.
      const versions = Object.entries(all.versions).map(([k, x]) => ({ version: k, at: all.time[k], proof: x.dist?.attestations ? `https://registry.npmjs.org/-/npm/v1/attestations/${name.replace('/', '%2f')}@${encodeURIComponent(k)}` : null })), times = versions.map(x => x.at);
      const answer = once(url => json(url, options)), mine = versions.find(x => x.version === version).proof;
      return {
        proofs: mine ? ofNpm(name, version, v.dist.integrity, await answer(mine)) : [],
        source: v.dist.tarball, publishedAt: time(all.time[version]), changedAt: newest(times), firstAt: oldest(times),
        proofBefore: lostProof(versions, version, semver), proofMoved: await movedProof(versions, version, semver, async url => placeInNpm(await answer(url))), licence: named(old.join(' OR ')),
        unmaintained: v.deprecated ? `deprecated: ${v.deprecated}` : null, scripts: Boolean(v.hasInstallScript ?? ['preinstall', 'install', 'postinstall'].some(s => v.scripts?.[s])),
        repository: v.repository?.url ?? v.repository, archive: { url: v.dist.tarball, kind: 'tar', size: v.dist.unpackedSize },
      };
    },
  },
  PyPI: {
    hosts: ['pypi.org', 'files.pythonhosted.org'],
    async look(name, version, options) {
      const [all, one] = await Promise.all([json(`https://pypi.org/simple/${encodeURIComponent(name)}/`, { ...options, headers: { accept: 'application/vnd.pypi.simple.v1+json' } }), json(`https://pypi.org/pypi/${encodeURIComponent(name)}/${encodeURIComponent(version)}/json`, options)]);
      if (!all || !one?.urls.length) return null;
      const { info, urls } = one, state = all['project-status'], short = info.license?.length < 60 ? info.license : null, wheel = f => f.packagetype === 'bdist_wheel', versions = versionsOf(all.files), times = all.files.map(f => f['upload-time']);
      const classes = (info.classifiers ?? []).filter(c => c.startsWith('License :: ')).map(c => named(c.split(' :: ').pop()));
      const answer = once(async url => url.startsWith('https://pypi.org/') ? json(url, options) : null), known = new Map(all.files.map(f => [f.filename, f]));
      const own = urls.map(f => known.get(f.filename)).filter(f => f?.provenance).sort((a, b) => a['upload-time'] < b['upload-time'] ? 1 : -1).slice(0, FILES);
      return {
        proofs: await Promise.all(own.map(async f => { const proof = await answer(f.provenance); return { kind: 'PyPI', name: f.filename, sum: f.hashes?.sha256 ?? null, place: placeInPyPI(proof), proof }; })),
        // The newest file counts: one can be added to an old version.
        source: `https://pypi.org/project/${name}/${version}/`, publishedAt: newest(urls.map(f => f.upload_time_iso_8601)), changedAt: newest(times), firstAt: oldest(times), proofBefore: lostProof(versions, version, python),
        proofMoved: await movedProof(versions, version, python, async url => placeInPyPI(await answer(url))),
        licence: named(info.license_expression) ?? named(short) ?? (classes.length ? classes.join(' OR ') : null),
        unmaintained: state && state.status !== 'active' ? `${state.status}${state.reason ? `: ${state.reason}` : ''}` : info.classifiers?.includes('Development Status :: 7 - Inactive') ? 'its maker calls it inactive' : info.yanked ? 'this version was withdrawn' : null,
        scripts: !urls.some(wheel), repository: Object.values(info.project_urls ?? {}).find(u => /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(u)),
        archive: urls.filter(f => /\.(whl|zip|tar\.gz)$/.test(f.filename)).sort((a, b) => a.size - b.size).map(f => ({ url: f.url, kind: f.filename.endsWith('.gz') ? 'tar' : 'zip', size: f.size }))[0],
      };
    },
  },
  'crates.io': {
    hosts: ['index.crates.io', 'crates.io', 'static.crates.io'],
    async look(name, version, options) {
      const turn = crates; let next; crates = new Promise(r => { next = r; });
      await turn;
      try {
        const all = await json(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}`, options), v = all?.versions.find(x => x.num === version);
        return v ? {
          source: `https://crates.io/crates/${name}/${version}`, publishedAt: time(v.created_at), changedAt: newest(all.versions.map(x => x.created_at)), licence: named(v.license?.replaceAll('/', ' OR ')),
          unmaintained: v.yanked ? 'this version was withdrawn' : null, scripts: false, repository: all.crate.repository, archive: { url: `https://static.crates.io/crates/${name}/${name}-${version}.crate`, kind: 'tar', size: v.crate_size },
        } : null;
      } finally { wait(1000).then(next); }
    },
  },
  Go: {
    hosts: ['proxy.golang.org'],
    // The version of the language is no part that somebody took in.
    own: ['stdlib', 'toolchain'],
    async look(name, version, options) {
      const place = `https://proxy.golang.org/${slashes(name.replace(/[A-Z]/g, c => `!${c.toLowerCase()}`))}`, v = `v${version.replace(/^v/, '')}`.replace(/[A-Z]/g, c => `!${c.toLowerCase()}`);
      const [one, last] = [await json(`${place}/@v/${v}.info`, options), await json(`${place}/@latest`, options)];
      if (!one) return null;
      const about = last && await ask(`${place}/@v/${last.Version}.mod`, options).then(r => r.ok ? r.text() : ''), note = about?.match(/\/\/ Deprecated: (.*)[\s\S]*?^module /m)?.[1];
      return {
        source: `${place}/@v/${v}.zip`, publishedAt: time(one.Time), changedAt: newest([one.Time, last?.Time]), licence: null, unmaintained: note ? `deprecated: ${note}` : null, scripts: false,
        repository: name.startsWith('github.com/') ? `https://${name}` : null, archive: { url: `${place}/@v/${v}.zip`, kind: 'zip' },
      };
    },
  },
  NuGet: {
    hosts: ['api.nuget.org', 'www.nuget.org'],
    async look(name, version, options) {
      const index = await json(`https://api.nuget.org/v3/registration5-gz-semver2/${encodeURIComponent(name.toLowerCase())}/index.json`, options);
      if (!index) return null;
      const pages = await Promise.all(index.items.map(async p => p.items ?? (await json(p['@id'], options))?.items ?? [])), all = pages.flat(), found = all.find(x => x.catalogEntry.version.split('+')[0].toLowerCase() === version.toLowerCase());
      if (!found) return null;
      // A version that was taken off the list has the year 1900.
      const e = found.catalogEntry, date = t => Date.parse(t) > 0 ? time(t) : null;
      return {
        source: `https://www.nuget.org/packages/${name}/${version}`, publishedAt: date(e.published), changedAt: newest(all.map(x => date(x.catalogEntry.published))), licence: named(e.licenseExpression),
        unmaintained: e.deprecation ? `deprecated: ${(e.deprecation.reasons ?? []).join(', ')}` : null, scripts: false, repository: e.projectUrl, archive: { url: found.packageContent, kind: 'zip' },
      };
    },
  },
  Pub: {
    hosts: ['pub.dev', 'pub.dartlang.org'],
    async look(name, version, options) {
      const all = await json(`https://pub.dev/api/packages/${encodeURIComponent(name)}`, options), v = all?.versions.find(x => x.version === version);
      return v ? {
        source: v.archive_url, publishedAt: time(v.published), changedAt: newest(all.versions.map(x => x.published)), licence: null, unmaintained: all.isDiscontinued ? 'its maker gave it up' : v.retracted ? 'this version was withdrawn' : null,
        scripts: false, repository: v.pubspec.repository ?? v.pubspec.homepage, archive: { url: v.archive_url, kind: 'tar' },
      } : null;
    },
  },
};

const kindOf = kind => Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;

// The files of an archive as { name, text } if `wanted(name)`, or { unread } if it is too large or of a form that is not read.
async function filesOf(archive, wanted, options) {
  if (!archive?.url) return { unread: 'the registry names no archive' };
  if (archive.size > LARGEST) return { unread: 'too large' };
  const r = await ask(archive.url, options);
  if (!r.ok || +r.headers.get('content-length') > LARGEST) { await r.body?.cancel(); return { unread: r.ok ? 'too large' : `${new URL(archive.url).host} answered ${r.status}` }; }
  const parts = []; let size = 0;
  for await (const chunk of r.body) { parts.push(chunk); size += chunk.length; if (size > LARGEST) return { unread: 'too large' }; }
  try { return { files: [...entries(Buffer.concat(parts), archive.kind, GROWS_TO)].filter(e => e.data && wanted(e.name)).map(e => ({ name: e.name, text: e.data.toString('utf8') })) }; } catch (e) { return { unread: e.message }; }
}

// The place of the code: { archived, changedAt, licence }, { silent } if it gives no more answers for now, or null if it is another place.
async function codeOf(repository, options) {
  const [, name] = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/#?].*)?$/.exec(repository ?? '') ?? [];
  if (!name) return null;
  const r = await ask(`https://api.github.com/repos/${name}`, options);
  if (r.ok) { const j = await r.json(); return { archived: j.archived, changedAt: time(j.pushed_at), licence: j.license?.spdx_id && j.license.spdx_id !== 'NOASSERTION' ? j.license.spdx_id : null }; }
  await r.body?.cancel();
  return r.status === 404 || r.status === 451 ? null : { silent: `api.github.com answered ${r.status}` };
}

module.exports = { hosts: kind => kindOf(kind)?.hosts ?? null, isOwn: (kind, name) => Boolean(kindOf(kind)?.own?.includes(name)), look: (kind, ...more) => kindOf(kind).look(...more), filesOf, codeOf, lostProof, movedProof, placeInNpm, placeInPyPI, versionsOf };
