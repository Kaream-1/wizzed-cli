'use strict';
// Loaded before wz by T1-01. Ends the program at the first attempt to open a port.
const stop = what => function () { process.stderr.write(`PORT OPENED by ${what}\n`); process.exit(99); };
require('net').Server.prototype.listen = stop('net');
require('dgram').Socket.prototype.bind = stop('dgram');
