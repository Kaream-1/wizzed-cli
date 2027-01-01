'use strict';
// R6-32, the opposite of R6-31: a closed site, a test copy and pages behind a sign-in. Three planted cases are in seo-pack.test.js; here are the others.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { lacking } = require('./interface-project.js');
const { page, sitemap, robots, site, looked } = require('./seo-site.js');
const { read, isClosed, isSignIn } = require('../packs/seo/settings.js');
const { ready } = require('../packs/seo/check.js');

const hidden = '<meta name="robots" content="noindex">', to = location => ({ status: 302, headers: { location } });

test('T6-32 a closed site whose sign-in page is not to be found either stays quiet', { skip: lacking() }, async t => {
  const r = await looked(t, 'hidden', { traits: ['closed-website'], pages: { '/sign-in': page('/sign-in', { head: hidden }), '/': to('/sign-in?next=1'), '/sign-in?next=1': to('/sign-in'), '/files': to('https://id.example/start'), '/secret': { status: 404 }, '/old': { status: 403 } }, settings: { address: undefined, closed: { pages: ['/', '/files', '/secret', '/old'], signIn: '/sign-in' } } });
  assert.equal(r.code, 0, r.text); assert.match(r.text, /4 closed addresses asked without a sign-in/); assert.match(r.text, /names no copy for tests/);
  assert.match(r.text, /note: \/secret: answers 404\. That hides it, or the address is not written correctly/);
});

test('T6-32 a sign-in that is told where to go on afterwards is still a sign-in', { skip: lacking() }, async t => {
  const signIn = '/sign-in', on = '/sign-in?next=%2Fdesk%2F', ask = head => looked(t, 'hidden', { pages: { '/desk/': to(on), [on]: page(signIn, { head }), '/sitemap.xml': sitemap(on) }, copy: { '/': to('/sign-in?next=/'), '/sign-in?next=/': page(signIn, { head }), '/desk/': to(on), [on]: page(signIn, { head }) }, settings: { closed: { pages: ['/desk/'], signIn }, copy: { site: site('copy.json'), signIn } } });
  const [good, bad] = await Promise.all([ask(hidden), ask('')]);
  assert.match(good.text, /^fault: \/sign-in\?next=%2Fdesk%2F: is in the sitemap/m); assert.match(good.text, /^1 fault$/m, good.text);
  assert.match(bad.text, /^fault: \/sign-in\?next=%2Fdesk%2F the test copy: \/sign-in\?next=\/ the test copy: \/sign-in\?next=%2Fdesk%2F: the page where somebody signs in can be found/m);
  assert.doesNotMatch(bad.text, /is open to everybody|leads to the public page/);
});

test('T6-32 a page whose address asks for something is no sign-in, even if the sign-in lies at the same place', { skip: lacking() }, async t => {
  const r = await looked(t, 'hidden', { pages: { '/': page('/', { head: hidden }), '/?id=3': page('/?id=3') }, settings: { closed: { pages: ['/?id=3'], signIn: '/' } } });
  assert.equal(r.code, 1, r.text); assert.match(r.text, /^fault: \/\?id=3: is open to everybody/m);
});

test('T6-32 a closed address in Arabic letters is known in each spelling', { skip: lacking() }, async t => {
  const at = encodeURI('/مكتب'), r = await looked(t, 'hidden', { pages: { [at]: { status: 401 }, [`${at}/a`]: page('/a'), '/sitemap.xml': sitemap('/مكتب/a', `${at.toLowerCase()}/b`) }, settings: { closed: { pages: ['/مكتب'] } } });
  assert.equal(r.code, 1, r.text); assert.ok(r.text.includes(`${at}/a ${at}/b: is in the sitemap`), r.text);
});

test('T6-32 each way in which a page looks protected and is not', { skip: lacking() }, async t => {
  const r = await looked(t, 'hidden', {
    pages: {
      '/robots.txt': robots('User-agent: *', 'Disallow: /blocked', 'Disallow: /both'), '/sitemap.xml': sitemap('/', '/inner/deep'), '/': page('/'),
      '/blocked': page('/blocked'), '/noindex': page('/noindex', { head: hidden }), '/both': page('/both', { head: hidden }), '/inner/': to('/inner/start'), '/inner/start': { ...page('/x'), headers: { 'x-robots-tag': 'noindex' } }, '/plain': { headers: { 'content-type': 'application/json' }, body: '{}' },
      '/signed': to('/sign-in'), '/sign-in': page('/sign-in'), '/fails': { status: 500 }, '/round': to('/round'), '/home': to('/'),
    }, settings: { pages: ['/'], closed: { pages: ['/blocked', '/noindex', '/both', '/inner/', '/plain', '/signed', '/fails', '/round', '/home'], signIn: '/sign-in' } },
  });
  assert.equal(r.code, 1, r.text);
  for (const says of [/\/blocked: is open to everybody\. The robots file closes it.*not enough/, /\/both: is open to everybody\. The robots file closes it.*not enough/, /\/noindex \/inner\/: is open to everybody\. "noindex" keeps it out of the results, and protects nothing/, /\/plain: is open to everybody\. Nothing keeps it out/, /\/sign-in: the page where somebody signs in can be found/,
    /\/fails: answers 500, so nobody can tell/, /\/round: leads from one address to the next without an end/, /note: \/home: leads to the public page \//, /\/inner\/deep: is in the sitemap, and nobody may find it/, /note: \/blocked \/both: the robots file names it/]) assert.match(r.text, says);
});

test('T6-32 a limit of the network counts only with its file and with "noindex"', { skip: lacking() }, async t => {
  const pages = { '/a': page('/a', { head: hidden }), '/b': page('/b') }, files = { 'proxy.conf': 'allow 10.0.0.0/8; deny all;' };
  const ask = (closed, network) => looked(t, 'hidden', { pages, files, settings: { closed: { pages: [closed], network } } });
  const [good, second, none] = await Promise.all([ask('/a', 'proxy.conf'), ask('/b', 'proxy.conf'), ask('/a', 'no.conf')]);
  assert.equal(good.code, 0, good.text); assert.match(good.text, /note: \/a: a person has to look: .*proxy\.conf has to keep everybody else out/);
  assert.equal(second.code, 1); assert.match(second.text, /\/b: lacks "noindex" as the second line/);
  assert.equal(none.code, 1); assert.match(none.text, /there is no such file/); assert.match(none.text, /\/a: is open to everybody/);
});

test('T6-32 a test copy is asked as a whole, also where the real site is closed correctly', { skip: lacking() }, async t => {
  const r = await looked(t, 'hidden', { pages: { '/desk': { status: 401 }, '/': page('/') }, copy: { '/': { status: 401 }, '/desk': page('/desk', { head: hidden }) }, settings: { pages: ['/'], closed: { pages: ['/desk'] } } });
  assert.equal(r.code, 1, r.text); assert.match(r.text, /^fault: the test copy: \/desk: is open to everybody/m); assert.match(r.text, /^1 fault$/m);
});

test('T6-32 seo.json: what is missing or wrong is named with its field', t => {
  const folder = tempFolder(t), write = x => fs.writeFileSync(path.join(folder, 'seo.json'), JSON.stringify(x)), good = { schemaVersion: 1, site: site('x'), address: 'https://a.example', pages: ['/'], closed: { pages: ['/desk/'], signIn: '/in' } };
  assert.match(read(folder).faults.join(), /seo\.json is missing/); assert.equal(ready(folder), 'a site that can be started');
  const says = (more, traits) => { write({ ...good, ...more }); return read(folder, traits).faults.join(); };
  assert.equal(says({}, ['public-website', 'closed-website']), '');
  for (const [part, more, traits] of [['address must', { address: 'https://a.example/' }], ['address is missing', { address: undefined }], ['pages must', { pages: ['en'] }], ['pages must', { pages: ['//evil.example'] }], ['closed must', { closed: { pages: ['/x'], password: 'y' } }], ['copy must', { copy: { site: { run: ['x'] } } }], ['neither', { pages: undefined, closed: undefined }],
    ['pages is missing.*public-website', { pages: undefined }, ['public-website']], ['closed is missing.*closed-website', { closed: undefined }, ['closed-website']], ['"page" is an unknown field', { page: 1 }]]) assert.match(says(more, traits), new RegExp(part));
  says({ site: undefined }); assert.match(ready(folder), /does not say how the site starts/);
  assert.deepEqual(['/in', '/in?next=/', '/inn', '/in/x'].map(at => isSignIn(at, '/in')), [true, true, false, false]); assert.equal(isSignIn('/in', undefined), false);
  const closed = isClosed(good);
  assert.deepEqual(['/desk', '/desk/', '/desk/a?b', '/desktop', '/', '/in'].map(closed), [true, true, true, false, false, false]);
  assert.deepEqual(['/?id=3', '/?id=3&a', '/?id=31', '/'].map(isClosed({ closed: { pages: ['/?id=3'] } })), [true, true, false, false]);
  assert.deepEqual(['/', '/a', '/in'].map(isClosed({ closed: { pages: ['/'], signIn: '/in' } })), [true, true, false]);
});
