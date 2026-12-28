'use strict';
// What is measured inside the open page. Each function is sent to the browser as text, together with `shared`, so none may use anything else.
/* global document, window, innerWidth, getComputedStyle, NodeFilter, Element, matchMedia, CSS */

function shared() {
  const short = text => text.trim().replace(/\s+/g, ' ').slice(0, 40);
  const nameOf = e => { const c = typeof e.className === 'string' && e.className.trim().split(/\s+/)[0], text = short(e.textContent ?? ''); return `${e.localName}${e.id ? `#${e.id}` : c ? `.${c}` : ''}${text ? ` "${text}"` : ''}`; };
  const seen = e => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const everything = () => [...document.body.querySelectorAll('*')].filter(e => !['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'BR', 'WBR'].includes(e.tagName) && seen(e));
  const texts = root => { const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = []; for (let n; (n = walk.nextNode());) if (n.data.trim() && !['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(n.parentElement?.tagName) && seen(n.parentElement)) found.push(n); return found; };
  const boxOf = (node, from, to) => { const range = document.createRange(); if (from === undefined) range.selectNodeContents(node); else { range.setStart(node, from); range.setEnd(node, to); } return range.getBoundingClientRect(); };
  const focusable = () => everything().filter(e => e.tabIndex >= 0 && !e.disabled && !e.closest('[inert]') && e.matches('a[href], area[href], button, input:not([type=hidden]), select, textarea, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable]') && !(e.type === 'radio'));
  return { short, nameOf, seen, everything, texts, boxOf, focusable };
}

// Elements that wait for a click but cannot be reached with the keyboard, and the number of those that can.
function keyboard({ nameOf, everything, focusable }) {
  const style = document.createElement('style'); style.textContent = '*, *::before, *::after { transition: none !important; }'; document.head.append(style);
  const reachable = focusable(), within = e => reachable.some(f => f === e || f.contains(e) || e.contains(f)) || e.closest('label, a[href], button, summary, [tabindex]');
  const pointed = e => getComputedStyle(e).cursor === 'pointer' && getComputedStyle(e.parentElement).cursor !== 'pointer';
  const look = e => [e, e.parentElement].flatMap(x => [null, '::before', '::after'].map(p => { const s = getComputedStyle(x, p); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.backgroundColor, s.borderColor, s.borderWidth, s.color, s.textDecoration, s.opacity, s.transform, s.top].join(); })).join('|');
  window.wzWalk = { reachable, look, before: new Map(reachable.map(e => [e, look(e)])) };
  document.activeElement?.blur?.();
  return { count: reachable.length, unreachable: everything().filter(e => (e.onclick || e.hasAttribute('onclick') || window.wzWaitsForClick?.(e) || pointed(e)) && e !== document.body && !e.matches('option, video, canvas') && !within(e)).map(nameOf) };
}

// Where the focus is after one press of the key.
function step({ nameOf }) {
  let e = document.activeElement;
  while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  const { reachable, look, before } = window.wzWalk, at = reachable.indexOf(e);
  return { at, name: nameOf(e), shown: at < 0 || e.localName === 'iframe' || look(e) !== before.get(e) };
}

function tooWide({ nameOf, everything }) {
  const root = document.scrollingElement, wide = innerWidth;
  if (Math.max(root.scrollWidth, document.body.scrollWidth) <= wide + 1) return null;
  const over = everything().filter(e => { const r = e.getBoundingClientRect(); return r.right > wide + 1 || r.left < -1; });
  return { width: root.scrollWidth, screen: wide, first: over.filter(e => !over.some(o => o !== e && o.contains(e))).map(nameOf).slice(0, 3) };
}

// Colours, fonts, sizes, corners and distances that the design file does not name.
function values({ nameOf, everything }, known) {
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), cache = new Map(), found = new Map();
  const read = text => { if (!cache.has(text)) { pen.clearRect(0, 0, 1, 1); pen.fillStyle = text; pen.fillRect(0, 0, 1, 1); cache.set(text, [...pen.getImageData(0, 0, 1, 1).data]); } return cache.get(text); };
  const allowed = known.colours.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))), hex = c => `#${c.slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join('')}`;
  const add = (what, e) => { if (!found.has(what)) found.set(what, { what, where: nameOf(e), count: 0 }); found.get(what).count++; };
  // A colour that shines through is not exact any more when the browser gives it back.
  const colour = (text, e) => { const c = read(text), far = c[3] < 255 ? 6 : 2; if (c[3] > 0 && !allowed.some(a => a.every((n, i) => Math.abs(n - c[i]) <= far))) add(`colour ${hex(c)}`, e); };
  const length = (what, list, text, e) => { const n = parseFloat(text); if (n > 0 && !list.some(k => Math.abs(k - n) <= .5)) add(`${what} ${Math.round(n * 100) / 100}px`, e); };
  for (const e of everything()) {
    if (e.closest('svg') || e.matches('iframe, video, audio, canvas, option')) continue;
    const s = getComputedStyle(e), box = e.getBoundingClientRect(), says = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || e.matches('input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file]), select, textarea');
    if (says) {
      colour(s.color, e);
      const font = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      if (known.fonts.length && !known.fonts.includes(font.toLowerCase())) add(`font ${font}`, e);
      if (known.sizes.length) length('font size', known.sizes, s.fontSize, e);
    }
    colour(s.backgroundColor, e);
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      if (parseFloat(s[`border${side}Width`]) > 0 && !['none', 'hidden'].includes(s[`border${side}Style`])) colour(s[`border${side}Color`], e);
      length('distance', known.distances, s[`padding${side}`], e);
    }
    // Round as a whole, such as a dot or a pill, is a form and not a size of corner.
    for (const corner of ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft']) { const r = s[`border${corner}Radius`].split(' ')[0]; if (!r.endsWith('%') && parseFloat(r) < Math.min(box.width, box.height) / 2) length('corner', known.corners, r, e); }
    if (/flex|grid/.test(s.display)) for (const gap of [s.rowGap, s.columnGap]) length('distance', known.distances, gap, e);
  }
  return [...found.values()];
}

// What still moves for somebody who asked for less motion. Fading and changes of colour are no motion.
async function motion({ nameOf, everything }) {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) throw new Error('the browser does not ask for less motion');
  const MOVES = /^(transform|translate|scale|rotate|offset.*|top|left|right|bottom|inset.*|margin.*|padding.*|width|height|max-?width|max-?height|min-?width|min-?height|grid-?template.*)$/i, found = new Map();
  const add = (e, how) => { if (e && !found.has(e)) found.set(e, `${nameOf(e)}: ${how}`); }, wait = ms => new Promise(r => setTimeout(r, ms));
  for (const a of document.getAnimations()) if (a.playState === 'running' && a.effect?.getKeyframes?.().some(k => Object.keys(k).some(p => MOVES.test(p)))) add(a.effect.target, `the animation ${a.animationName ?? 'of a script'}`);
  const rules = [], visit = list => { for (const r of list) { if (r.media && !matchMedia(r.media.mediaText).matches) continue; if (r.selectorText && /:(hover|focus|active)/.test(r.selectorText) && [...r.style].some(p => MOVES.test(p))) rules.push(r.selectorText.replace(/:(hover|focus-visible|focus-within|focus|active)/g, '')); if (r.cssRules) visit(r.cssRules); } };
  for (const sheet of document.styleSheets) try { visit(sheet.cssRules); } catch { /* from another address: its rules cannot be read */ }
  const answers = e => rules.some(r => { try { return e.matches(r); } catch { return false; } });
  const all = everything();
  for (const e of all) {
    const s = getComputedStyle(e), times = s.transitionDuration.split(',').map(parseFloat);
    if (s.transitionProperty.split(',').some((p, i) => times[i % times.length] > 0.01 && (MOVES.test(p.trim()) || (p.trim() === 'all' && answers(e))))) add(e, `the transition of ${s.transitionProperty}`);
    if (e.matches('video') && e.autoplay && !e.paused) add(e, 'a film that starts by itself');
  }
  if (getComputedStyle(document.documentElement).scrollBehavior === 'smooth') add(document.documentElement, 'smooth scrolling');
  const places = () => all.map(e => { const r = e.getBoundingClientRect(); return [r.left + window.scrollX, r.top + window.scrollY, r.width, r.height]; });
  let last = places(); const often = new Map();
  for (let i = 0; i < 4; i++) { await wait(120); const now = places(); now.forEach((p, n) => { if (p.some((v, k) => Math.abs(v - last[n][k]) > .3)) often.set(n, (often.get(n) ?? 0) + 1); }); last = now; }
  // Once is a page that is still loading; again and again is motion. Only the innermost one is named.
  const moved = [...often].filter(([, n]) => n > 1).map(([n]) => all[n]);
  if (![...found.keys()].some(e => moved.includes(e))) for (const e of moved.filter(m => !moved.some(o => o !== m && m.contains(o)))) add(e, 'a script');
  return [...found.values()];
}

// The writing direction of a page (R6-30): mirrored, not cut off, and nothing in the wrong order inside a line.
function directions({ short, nameOf, everything, texts, boxOf }) {
  const RTL = /^(ar|arc|ckb|dv|fa|he|iw|ks|ps|sd|ug|ur|yi)\b/i, STRONG = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/, html = document.documentElement, all = texts(document.body);
  const letters = all.map(n => n.data).join(''), counted = r => (letters.match(r) ?? []).length;
  const rtl = RTL.test(html.lang) || counted(/[\u0590-\u08ff]/g) > counted(/[a-z]/gi), found = { rtl, mirrored: [], cut: [], order: [], foreign: [], notes: [] };

  const hides = v => ['hidden', 'clip'].includes(v);
  for (const e of everything()) {
    const s = getComputedStyle(e), across = hides(s.overflowX), down = hides(s.overflowY);
    if (!(across || down) || e.closest('[aria-hidden=true]')) continue;
    const box = e.getBoundingClientRect(), over = texts(e).find(n => {
      const r = boxOf(n), apart = r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom;
      return !apart && ((across && (r.left < box.left - 2 || r.right > box.right + 2)) || (down && (r.bottom > box.bottom + r.height * .25 || r.top < box.top - r.height * .25)));
    });
    if (!over) continue;
    const meant = s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none', control = e.closest('button, a, label, h1, h2, h3, h4, h5, h6, th, [role=button], [role=tab]');
    (meant && !control ? found.notes : found.cut).push(meant && !control ? `shortened with dots: ${nameOf(e)}` : nameOf(e));
  }
  if (!rtl) return found;

  if (getComputedStyle(document.body).direction !== 'rtl') { found.mirrored.push('the page is not set to right-to-left (dir="rtl")'); return found; }
  // The same page is laid out once more from left to right. What stands in the middle stays; whatever else stays was never mirrored.
  const holders = [html, document.body].filter(e => e.hasAttribute('dir')), own = e => { const d = e.closest('[dir]'); return d && !holders.includes(d); };
  const items = [...all.filter(n => !own(n.parentElement)).map(n => ({ e: n.parentElement, box: () => boxOf(n) })), ...everything().filter(e => e.matches('input, select, textarea, button, img, svg, video') && !own(e)).map(e => ({ e, box: () => e.getBoundingClientRect() }))];
  const measure = () => items.map(i => { const r = i.box(); return [r.left, r.right]; }), wide = html.clientWidth, before = measure(), was = holders.map(e => e.getAttribute('dir'));
  if (holders.length) {
    holders.forEach(e => e.setAttribute('dir', 'ltr')); const after = measure(); holders.forEach((e, i) => e.setAttribute('dir', was[i]));
    const stays = items.filter((_, i) => Math.abs(before[i][0] - after[i][0]) < 1 && Math.abs(before[i][1] - after[i][1]) < 1 && Math.abs(before[i][0] - (wide - before[i][1])) > 4).map(i => i.e);
    found.mirrored.push(...new Set(stays.filter(e => !stays.some(o => o !== e && o.contains(e))).map(nameOf)));
  } else found.notes.push('the direction does not come from an attribute dir, so mirroring could not be tried');

  // Signed numbers, telephone numbers and foreign words keep their own order. The place of each letter on the screen tells it.
  const RUN = /[+\-\u2212#@]?[A-Za-z0-9](?:[A-Za-z0-9 .,:/@%+\-()#&_'=?]*[A-Za-z0-9%+#)])?/g, matters = t => /^[+\-\u2212]\d/.test(t) || (/[A-Za-z]/.test(t) && /[^A-Za-z]/.test(t)) || (/[ +\-()]/.test(t) && t.replace(/\D/g, '').length > 6);
  for (const n of all) {
    if (getComputedStyle(n.parentElement).direction !== 'rtl') continue;
    if (!STRONG.test(n.data) && !n.parentElement.closest('[lang]:not(html, body)') && !n.parentElement.closest('code, pre, address, bdi') && n.data.trim().split(/\s+/).filter(w => /^[A-Za-z]{2,}/.test(w)).length > 2) found.foreign.push(short(n.data));
    for (const m of n.data.matchAll(RUN)) {
      if (!matters(m[0])) continue;
      let last = null, wrong = false;
      for (let i = 0; i < m[0].length; i++) { if (m[0][i] === ' ') continue; const r = boxOf(n, m.index + i, m.index + i + 1); if (last && Math.abs(r.top - last.top) < 2 && r.left < last.left - .5) wrong = true; last = r; }
      if (wrong) found.order.push(m[0].trim());
    }
  }
  return found;
}

const send = (work, ...args) => `(${work})((${shared})(), ${args.map(a => JSON.stringify(a)).join(', ')})`;
module.exports = Object.fromEntries(Object.entries({ keyboard, step, tooWide, values, motion, directions }).map(([name, work]) => [name, (...args) => send(work, ...args)]));
