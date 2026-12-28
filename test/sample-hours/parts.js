'use strict';
// The tests of the parts, each by itself.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'parts-')), api = require('./api/hours.js')(folder), file = require('./export/file.js');
assert.ok(api.add({ name: 'ana', day: '2026-11-30', hours: 7 })); assert.ok(!api.add({ name: 'ana', day: '2026-11-30', hours: 8 }));
assert.equal(api.month('2026-11').length, 1); assert.equal(api.month('2026-10').length, 0);
file.write(folder, '2026-11', [{ name: 'ana', day: '2026-11-30', hours: 7 }]);
assert.match(fs.readFileSync(path.join(folder, file.FOLDER, '2026-11.csv'), 'utf8'), /ana;2026-11-30;7/);
assert.ok(require('child_process').spawnSync(process.execPath, ['--check', 'web/server.js']).status === 0);
fs.rmSync(folder, { recursive: true });
