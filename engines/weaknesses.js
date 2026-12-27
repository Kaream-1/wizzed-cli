'use strict';
// Asks osv.dev for published weaknesses of the parts of our own engines. It learns the parts of Wizzed, never those of a project.
// The scanner for projects is chosen in WP1.07.
const ADDRESS = 'https://api.osv.dev/v1/', LIMIT = 20_000, SERIOUS = ['HIGH', 'CRITICAL'];

async function ask(way, body) {
  const r = await fetch(ADDRESS + way, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(LIMIT) });
  if (!r.ok) throw new Error(`osv.dev answered ${r.status}`);
  return r.json();
}

// One list per part { ecosystem, name, version }: [{ id, also, severity, serious, summary }]. It throws if the answer is not complete.
async function weaknesses(parts) {
  if (!parts.length) return [];
  const { results } = await ask('querybatch', { queries: parts.map(({ ecosystem, name, version }) => ({ package: { ecosystem, name }, version })) });
  if (results?.length !== parts.length || results.some(r => r.next_page_token)) throw new Error('osv.dev gave no complete answer');
  const lists = results.map(r => (r.vulns ?? []).map(v => v.id)), ids = [...new Set(lists.flat())], known = new Map();
  await Promise.all(Array.from({ length: 6 }, async () => { for (let id; (id = ids.pop());) known.set(id, await ask(`vulns/${encodeURIComponent(id)}`)); }));
  return lists.map(list => {
    const seen = new Set(), all = list.map(id => known.get(id)).filter(v => !v.withdrawn);
    const severityOf = v => String(v.database_specific?.severity ?? 'unknown').toUpperCase();
    // The same weakness can stand there under several names. The one that says how serious it is comes first.
    return all.sort((a, b) => (severityOf(a) === 'UNKNOWN') - (severityOf(b) === 'UNKNOWN')).filter(v => {
      const names = [v.id, ...(v.aliases ?? [])], again = names.some(n => seen.has(n));
      names.forEach(n => seen.add(n));
      return !again;
    }).map(v => ({ id: v.id, also: v.aliases ?? [], severity: severityOf(v).toLowerCase(), serious: SERIOUS.includes(severityOf(v)) || v.id.startsWith('MAL-'), summary: v.summary ?? '' }));
  });
}

module.exports = { weaknesses };
