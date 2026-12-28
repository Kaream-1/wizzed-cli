'use strict';
// The adapters with other abilities than their manifests name, for the reserves (R4-62, R4-63): { goOn, message, list } → status.
// With `t` until the end of that test. For a wz in a process of its own, test/person.js reads TEST_ABILITIES.
const adapters = require('../core/adapters.js');

const NONE = { goOn: 'unavailable', message: 'queued', list: 'unavailable' };
function abilities(status, t) {
  const { get, list } = adapters;
  const other = a => ({ ...a, manifest: { ...a.manifest, capabilities: { ...a.manifest.capabilities, ...Object.fromEntries(Object.entries(status).map(([name, s]) => [name, { status: s }])) } } });
  Object.assign(adapters, { get: id => other(get(id)), list: () => list().map(other) });
  const back = () => Object.assign(adapters, { get, list });
  t?.after(back);
  return back;
}
module.exports = { abilities, NONE };
