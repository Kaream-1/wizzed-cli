'use strict';
// Loaded before wz: a computer whose clock is wrong (TEST_CLOCK, in seconds), and one on which time went on (TEST_LATER, in seconds).
const os = require('os'), { uptime } = os, Real = Date;
const wrong = 1000 * (+(process.env.TEST_CLOCK ?? 0) + +(process.env.TEST_LATER ?? 0)), later = +(process.env.TEST_LATER ?? 0);
os.uptime = () => uptime() + later;
globalThis.Date = class extends Real {
  constructor(...given) { if (given.length) super(...given); else super(Real.now() + wrong); }
  static now() { return Real.now() + wrong; }
};
