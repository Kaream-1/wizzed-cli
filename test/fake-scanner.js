'use strict';
// Loaded before wz by the tests that do not test the engines themselves: small programs take the place of the two scanners and of the verifier, so that
// no test needs their files. The secret scanner knows one text, the weakness scanner one part. T2-11 and T2-12 also use the real ones.
const fs = require('fs'), path = require('path');
const SECRET = 'planted-' + 'secret';
// TEST_NO_ENGINE: this one is not replaced.  TEST_SCANNER: "half", "none", "ends" or "forgets", an answer that is not whole, no answer, a fault, an answer without the first part.
// TEST_PLACES: a file of fake-registry.js with what other addresses answer.
// TEST_KNOWN: the known weaknesses that the maker of the data has, otherwise there is no network.  TEST_ASKED: a file for what it was asked.

if (require.main === module) {
  const [, , id, ...words] = process.argv, option = name => words[words.indexOf(name) + 1], way = process.env.TEST_SCANNER;
  if (way === 'ends') process.exit(9);
  if (way === 'none') process.exit(0);
  if (id === 'provenance') {
    // A proof says itself what the verifier says about it: { attestations, planted: { state, place, why } }. T2-36 also uses the real one.
    fs.writeFileSync(words[1], JSON.stringify(JSON.parse(fs.readFileSync(words[0], 'utf8')).map(q => q.proof?.attestations.find(a => a.planted)?.planted ?? { state: 'good', place: q.place, why: null })));
  } else if (id === 'secrets') {
    const [folder] = words, findings = [];
    if (fs.existsSync(folder)) for (const e of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) if (e.isFile()) {
      const place = path.join(e.parentPath, e.name);
      fs.readFileSync(place, 'utf8').split('\n').forEach((l, i) => { if (l.includes(SECRET)) findings.push({ rule_id: 'planted', confidence: l.includes('perhaps') ? 'low' : 'high', match: { entropy: 2 }, location: { path: place, start_line: i + 1, end_line: i + 1 } }); });
    }
    fs.writeFileSync(option('--output'), JSON.stringify({ findings, scan: { state: way === 'half' ? 'partial' : 'complete' } }));
  } else {
    const known = ecosystem => { const data = path.join(process.env.OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY, 'osv-scalibr', ecosystem, 'all.zip'); return fs.existsSync(data) ? JSON.parse(fs.readFileSync(data, 'utf8')) : null; };
    // A list is { kind, parts: { name: version } }, or as wz makes one: { packages }; a kind of "" is a part of no registry. Like the real one it leaves out a list that it cannot read.
    const lists = words.filter((w, i) => words[i - 1] === '--lockfile').flatMap(file => { try { return [{ file, ...JSON.parse(fs.readFileSync(file, 'utf8')) }]; } catch { console.error(`Error: ${file}: could not extract: EOF`); return []; } });
    let nothing = false;
    const results = lists.map(({ file, parts: own, packages = {}, kind = own ? 'planted' : 'npm' }) => ({ source: { path: file }, packages: (own ? Object.entries(own) : Object.entries(packages).filter(([k]) => k).map(([k, v]) => [k.split('node_modules/').pop(), v.version])).slice(way === 'forgets' ? 1 : 0).map(([name, version]) => { nothing ||= !known(kind); return { package: { name, version, ecosystem: kind || undefined },
      groups: (known(kind) ?? []).filter(k => k.name === name && k.version === version).map(k => ({ ids: [k.id], max_severity: k.severity ?? '7.5' })) }; }) }));
    fs.writeFileSync(option('--output-file'), JSON.stringify({ results }));
    const parts = results.flatMap(r => r.packages);
    process.exitCode = !parts.length ? 0 : nothing ? 127 : parts.some(p => p.groups.length) ? 1 : 0;
  }
} else {
  const engines = require('../core/engines.js'), real = engines.command, off = (process.env.TEST_NO_ENGINE ?? '').split(',');
  engines.command = async (words, env) => {
    const id = words[0].startsWith(engines.PREFIX) ? words[0].slice(engines.PREFIX.length) : null;
    return ['secrets', 'weaknesses', 'provenance'].includes(id) && !off.includes(id) ? { words: [process.execPath, __filename, id, ...words.slice(1)], env } : real(words, env);
  };
  const { TEST_KNOWN: known, TEST_ASKED: asked, TEST_PLACES: places } = process.env, tag = '"one"';
  globalThis.fetch = async (address, { headers = {} } = {}) => {
    if (asked) fs.appendFileSync(asked, `${address}${headers['if-none-match'] ? ' again' : ''}\n`);
    if (places && !address.includes('osv-vulnerabilities')) { const { status = 404, data = '' } = JSON.parse(fs.readFileSync(places, 'utf8'))[address] ?? {}; return new Response(Buffer.from(data, 'base64'), { status }); }
    if (!known) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    if (headers['if-none-match'] === tag) return new Response(null, { status: 304 });
    return new Response(known, { headers: { etag: tag, 'content-length': String(Buffer.byteLength(known) + (process.env.TEST_CUT ? 9 : 0)) } });
  };
}
module.exports = { SECRET };
