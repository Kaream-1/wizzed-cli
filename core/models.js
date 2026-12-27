'use strict';
// Which agent and model does a step (AR-01). The first choice names a strength; the adapter knows which model has it. Only the
// device settings change that. No text of a session can.
const { models: FIRST } = require('../schema/defaults.json');
const { EXIT, WzError } = require('./envelope.js');
const config = require('./config.js');
const adapters = require('./adapters.js');

const wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message);

// `kind` is the class of the change; only the step "build" needs it. Returns { adapter, model, strength, by }
function choose(step, kind = null, { settings = config.load()?.agents, get = adapters.get, all = () => adapters.list().map(a => a.id) } = {}) {
  const row = Object.hasOwn(FIRST, step) ? FIRST[step] : null;
  if (!row) throw wrong(`"${step}" is not a step of a session. There are: ${Object.keys(FIRST).join(', ')}`);
  const strength = typeof row === 'string' ? row : row[kind];
  if (!strength) throw wrong(`The step "${step}" needs a class: ${Object.keys(row).join(', ')}`);
  const rows = (settings?.table ?? []).filter(r => r.step === step), own = rows.find(r => r.class === kind) ?? rows.find(r => (r.class ?? null) === null);
  if (own) return { adapter: get(own.agent), model: own.model, strength: null, by: 'settings' };
  const adapter = get((settings?.order ?? all())[0]);
  return { adapter, model: adapter.manifest.models[strength], strength, by: 'first choice' };
}

module.exports = { choose };
