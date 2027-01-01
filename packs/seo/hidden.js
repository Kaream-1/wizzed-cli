'use strict';
// R6-32, the opposite: what must not be found is asked without a sign-in. Only a sign-in or a limit of the network protects it.
// "noindex" is the second line, and a block in the robots file is none.
const fs = require('fs'), path = require('path');
const { withPages } = require('../interface/browser.js');
const { siteAt, several, read, robotsOf, sitemapOf } = require('./site.js');
const { isClosed, isSignIn, FILE } = require('./settings.js');

const STEPS = 10, DO = 'Put a sign-in or a limit of the network in front of it';

// Where an address ends after its redirects. `away`: at another site, which is where many sign in.
async function follow(site, at) {
  let a = await site.ask(at);
  for (let i = 0; a.leads && i < STEPS; i++) { if (a.leads.to === null) return { ...a, away: true }; a = await site.ask(a.leads.to); }
  return a;
}

// One started site. { places, closed(at), guard: { signIn, network }, name }
async function look(folder, site, browser, { places, closed, guard, name = '' }) {
  const faults = [], notes = [], robots = await robotsOf(site), asked = [...new Set(places)], ends = await several(asked, at => follow(site, at));
  const limit = guard.network && fs.statSync(path.join(folder, guard.network), { throwIfNoEntry: false })?.isFile();
  if (guard.network && !limit) faults.push([name || FILE, `${guard.network} is named as the limit of the network, and there is no such file`]);
  await read(browser, ends);
  const signIn = new Map();
  asked.forEach((at, i) => {
    const end = ends[i], says = name ? `${name}: ${at}` : at, blocked = robots.blocks(end.at), noindex = end.facts ? end.noindex : /noindex|none/i.test(end.robots) && 'noindex';
    if (end.away || [401, 403].includes(end.status)) return;
    if ([404, 410].includes(end.status)) return notes.push([says, `answers ${end.status}. That hides it, or the address is not written correctly`]);
    if (end.leads) return faults.push([says, `leads from one address to the next without an end, so nobody can tell whether it is protected`]);
    if (end.status < 200 || end.status >= 300) return faults.push([says, `answers ${end.status}, so nobody can tell whether it is protected`]);
    // Only who was led there has met a sign-in: "/?id=3" asked for itself is no sign-in at "/".
    if (end.at === guard.signIn || (end.at !== at && isSignIn(end.at, guard.signIn))) return signIn.set(end.at, { blocked, noindex });
    if (!closed(end.at)) return notes.push([says, `leads to the public page ${end.at}`]);
    if (limit) {
      notes.push([says, `a person has to look: it is open here, and ${guard.network} has to keep everybody else out`]);
      if (!noindex || blocked) faults.push([says, blocked ? `the robots file closes it ("${blocked}"), so no search engine gets to see a "noindex"` : 'lacks "noindex" as the second line, should the limit of the network fail']);
      return;
    }
    faults.push([says, `is open to everybody. ${blocked ? `The robots file closes it ("${blocked}"), and that alone is not enough: it protects nothing, and the address can still appear in the results` : noindex ? '"noindex" keeps it out of the results, and protects nothing' : 'Nothing keeps it out of the results'}. ${DO}`]);
  });
  for (const [at, { blocked, noindex }] of signIn) {
    const says = name ? `${name}: ${at}` : at;
    if (!noindex) faults.push([says, 'the page where somebody signs in can be found: it lacks "noindex"']);
    else if (blocked) faults.push([says, `the robots file closes the page where somebody signs in ("${blocked}"), so no search engine gets to see its "noindex"`]);
  }
  return { faults, notes, robots, asked: asked.length };
}

async function hidden(folder, settings) {
  const faults = [], notes = [], take = r => { faults.push(...r.faults); notes.push(...r.notes); return r.asked; }, parts = [];
  if (settings.closed) await withPages(folder, { site: settings.site, pages: settings.closed.pages }, async (browser, local) => {
    const site = siteAt(local, settings.address), closed = isClosed(settings), r = await look(folder, site, browser, { places: settings.closed.pages, closed, guard: settings.closed });
    parts.push(`${take(r)} closed ${r.asked === 1 ? 'address' : 'addresses'}`);
    const sitemap = await sitemapOf(site, r.robots, browser);
    for (const at of new Set(sitemap.pages.map(p => site.at(p)).filter(at => at !== null && (closed(at) || isSignIn(at, settings.closed.signIn))))) faults.push([at, 'is in the sitemap, and nobody may find it']);
    for (const rule of new Set(r.robots.groups.flatMap(g => g.rules).filter(x => !x.allow && x.path !== '/' && closed(x.path)).map(x => x.path))) notes.push([rule, 'the robots file names it, so everybody can read there that it exists']);
  });
  if (settings.copy) await withPages(folder, { site: settings.copy.site, pages: ['/'] }, async (browser, local) => {
    const r = await look(folder, siteAt(local, settings.address), browser, { places: ['/', ...settings.pages ?? [], ...settings.closed?.pages ?? []], closed: at => at !== settings.copy.signIn, guard: settings.copy, name: 'the test copy' });
    parts.push(`${take(r)} ${r.asked === 1 ? 'address' : 'addresses'} of the test copy`);
  });
  else notes.push([FILE, 'names no copy for tests. If there is one, nobody looked at it']);
  return { faults, notes, last: `${parts.length ? `${parts.join(' and ')} asked without a sign-in` : 'Nothing is named that must not be found'}. Only the site that starts on this computer was asked, not one that is already online.` };
}

module.exports = { hidden };
