'use strict';
// This device: the folder of Wizzed in the user profile and the device settings (Spec 01, sections 2 and 5.3).
const fs = require('fs'), os = require('os'), path = require('path');
const schemaCheck = require('./schema-check.js');

const home = (...parts) => path.join(os.homedir(), '.wizzed', ...parts);

// The settings, or null if this device has none yet.
function load() {
  const file = home('config.json');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  return schemaCheck.parse('config', text, file);
}

const deviceName = () => load()?.device ?? os.hostname();

module.exports = { home, load, deviceName };
