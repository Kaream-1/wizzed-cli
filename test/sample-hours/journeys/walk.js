'use strict';
// Goes one way through the started product, the way a browser does: node journeys/walk.js <worker|office|download>
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'hours-')), server = spawn(process.execPath, ['web/server.js', '0', data], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
const need = (text, part) => { if (!text.includes(part)) throw new Error(`"${part}" is not on the page: ${text.replace(/<[^>]*>/g, ' ').slice(0, 300)}`); return text; };
async function person(base) {
  let cookie = '';
  const go = async (way, form) => {
    const r = await fetch(base + way, { redirect: 'manual', headers: { cookie }, ...(form && { method: 'POST', body: new URLSearchParams(form) }) });
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return r.status === 303 ? go(r.headers.get('location')) : r.text();
  };
  return go;
}
const enter = async (go, day, hours) => { await go('/day', { day }); return go(`/time/${day}`, { hours }); };
const WAYS = {
  async worker(base) { const go = await person(base); await go('/sign-in', { name: 'Ana' }); need(await enter(go, '2026-11-30', '7,5'), 'Saved'); need(await go('/'), '2026-11-30: 7.5 hours'); },
  async office(base) { const a = await person(base); await a('/sign-in', { name: 'ana' }); await enter(a, '2026-11-30', '7.5'); const go = await person(base); await go('/sign-in', { name: 'olga' }); need(await go('/report', { month: '2026-11' }), 'Total: 7.5 hours'); },
  async download(base) {
    const a = await person(base); await a('/sign-in', { name: 'ana' }); await enter(a, '2026-11-30', '7.5');
    const go = await person(base); await go('/sign-in', { name: 'bert' }); await go('/report', { month: '2026-11' });
    const way = /href="(\/get\/[^"]+)"/.exec(need(await go('/file/2026-11', {}), 'Download'))[1]; need(await go(way), 'ana;2026-11-30;7.5');
  },
};
server.stdout.once('data', async line => {
  try { await WAYS[process.argv[2]](/http:\S+/.exec(String(line))[0]); console.log('reached'); } catch (e) { console.error(e.message); process.exitCode = 1; } finally { server.once('close', () => fs.rmSync(data, { recursive: true, force: true })); server.kill(); }
});
