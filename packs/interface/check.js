'use strict';
// The checks of the interface pack. usage: check.js <check>, in the folder of the component, or: check.js ready <component>
// A fault ends with 1. What only a person can judge is a note and ends with 0.
const settings = require('./settings.js');

const TAGS = 'wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22a,wcag22aa', MOST_STEPS = 150, FEW = 3;
const NO_CLAIM = 'Automatic checks find only a part of the faults. This is no statement that the pages conform to WCAG 2.2.';

const open = (size, address) => [['set', 'viewport', ...require('./browser.js').SIZES[size]], ['open', address]];

// For each page: work(ask, address, add). add(kind, text) notes a fault or a note of this page.
async function eachPage(folder, found, work) {
  const { withPages } = require('./browser.js'), all = { faults: new Map(), notes: new Map() };
  await withPages(folder, found, async (ask, address) => {
    for (const page of found.pages) await work(ask, address + page, (kind, text) => { const seen = all[kind].get(text) ?? new Set(); all[kind].set(text, seen.add(page)); });
  });
  const lines = kind => [...all[kind]].map(([text, pages]) => `${[...pages].slice(0, FEW).join(' ')}${pages.size > FEW ? ` and ${pages.size - FEW} more` : ''}: ${text}`);
  return { faults: lines('faults'), notes: lines('notes') };
}

const axeLine = v => `${v.id}: ${v.help}: ${v.nodes.slice(0, FEW).map(n => n.target.flat().join(' ')).join(' · ')}${v.nodeCount > FEW ? ` and ${v.nodeCount - FEW} more` : ''}`;

// The walk with the key through the whole page. It may go round, but never stay in a part of the page.
const reachedBy = steps => new Set(steps.filter(s => s && s.at >= 0).map(s => s.at)).size;
function judgeWalk(steps, { count }) {
  const shown = new Map(steps.filter(s => s && !s.shown).map(s => [s.name, `the focus cannot be seen on ${s.name}`])), faults = [...shown.values()];
  const reached = reachedBy(steps), end = steps.slice(-Math.ceil(steps.length / 2)), left = end.some(s => s === null) || new Set(end.map(s => s?.at)).size > end.length * .8;
  if (reached < count && !left) faults.push(`the keyboard cannot leave ${end.at(-1).name}: ${reached} of ${count} places are reached`);
  return faults;
}

const CHECKS = {
  'design-file': (folder, found) => require('./design.js').checkFile(folder, found),
  translations: async (folder, found) => require('./translations.js').check(folder, found),

  async accessibility(folder, found) {
    const inPage = require('./in-page.js');
    const r = await eachPage(folder, found, async (ask, address, add) => {
      const audit = a => { for (const v of a.violations) add('faults', axeLine(v)); for (const v of a.incomplete) add('notes', `a person has to look: ${axeLine(v)}`); };
      const [, , desk, keys] = await ask([...open('desk', address), ['a11y', '--tags', TAGS], ['eval', inPage.keyboard()]]);
      audit(desk);
      for (const name of keys.unreachable) add('faults', `no keyboard reaches ${name}, which waits for a click`);
      const round = Math.min(keys.count + 2, MOST_STEPS), one = [['press', 'Tab'], ['eval', inPage.step()]], steps = [];
      // One round reaches everything on a sound page. A second one shows whether the focus goes round or stays in a part.
      for (let i = 0; i < 2 && keys.count && reachedBy(steps) < keys.count; i++) steps.push(...(await ask([...Array(round)].flatMap(() => one))).filter((_, n) => n % 2));
      for (const f of judgeWalk(steps, keys)) add('faults', f);
      if (keys.count + 2 > MOST_STEPS) add('notes', `the walk with the keyboard ended after ${MOST_STEPS} steps`);
      const [, , phone, wide] = await ask([...open('phone', address), ['a11y', '--tags', TAGS], ['eval', inPage.tooWide()]]);
      audit(phone);
      if (wide) add('faults', `wider than the screen of ${wide.screen} pixels (${wide.width}): ${wide.first.join(' · ')}`);
    });
    return { ...r, last: NO_CLAIM };
  },

  async 'design-used'(folder, found) {
    const inPage = require('./in-page.js'), known = await require('./design.js').tokens(folder, found);
    return eachPage(folder, found, async (ask, address, add) => {
      const calm = ['set', 'media', 'light', 'reduced-motion'];
      const answers = await ask([calm, ...open('desk', address), ['eval', inPage.values(known)], ['eval', inPage.motion()], ...open('phone', address), ['eval', inPage.values(known)], ['eval', inPage.motion()]]);
      for (const v of [...answers[3], ...answers[7]]) add('faults', `${v.what} is not in ${found.design}: ${v.where}`);
      for (const m of [...answers[4], ...answers[8]]) add('faults', `moves although less motion was asked for: ${m}`);
    });
  },

  async directions(folder, found) {
    const inPage = require('./in-page.js');
    return eachPage(folder, found, async (ask, address, add) => {
      const answers = await ask(Object.keys(require('./browser.js').SIZES).flatMap(size => [...open(size, address), ['eval', inPage.directions()]]));
      for (const d of [answers[2], answers[5]]) {
        for (const m of d.mirrored) add('faults', `not mirrored: ${m}`);
        for (const c of d.cut) add('faults', `the text is cut off: ${c}`);
        for (const o of d.order) add('faults', `in the wrong order on the screen: ${o}. Put it into <bdi dir="ltr">`);
        for (const f of d.foreign) add('faults', `not translated: "${f}"`);
        for (const n of d.notes) add('notes', n);
      }
    });
  },
};

// { faults, notes, last }: what an exception of the project covers becomes a note with its reason.
async function look(name, folder) {
  const { settings: found, faults } = settings.read(folder);
  if (faults.length) return { faults, notes: [] };
  const r = await CHECKS[name](folder, found), own = (found.exceptions ?? []).filter(e => e.check === name), by = f => own.find(e => f.includes(e.finding));
  const unused = own.filter(e => !r.faults.some(f => f.includes(e.finding))).map(e => `the exception for ${JSON.stringify(e.finding)} is not needed any more`);
  return { ...r, faults: r.faults.filter(f => !by(f)), notes: [...r.notes, ...r.faults.filter(by).map(f => `allowed (${by(f).reason}): ${f}`), ...unused] };
}

// Without a readable file the answer is "yes": then the check itself runs and names the fault.
function ready(folder) {
  const { settings: found } = settings.read(folder);
  return found?.runsIn === 'other' ? 'this component does not run in a browser, and the pack has no tool for it yet' : 'pages in a browser';
}

async function main([name, component = '.']) {
  if (name === 'ready') return { text: ready(component), code: 0 };
  if (!Object.hasOwn(CHECKS, name)) return { text: `usage: check.js ${Object.keys(CHECKS).join(' | ')} | ready <component>`, code: 2 };
  const { faults, notes, last } = await look(name, process.cwd());
  return { text: [...notes.map(n => `note: ${n}`), ...last ? [last] : [], ...faults.map(f => `fault: ${f}`), faults.length ? `${faults.length} ${faults.length === 1 ? 'fault' : 'faults'}` : 'no fault found'].join('\n'), code: faults.length ? 1 : 0 };
}

module.exports = { look, ready, judgeWalk };
if (require.main === module) main(process.argv.slice(2)).catch(e => ({ text: `The check could not finish: ${e.message}`, code: 3 })).then(({ text, code }) => process.stdout.write(`${text}\n`, () => process.exit(code)));
