'use strict';
// tiny-date 1.4.2, https://example.com/tiny-date, MIT
exports.day = text => new Date(`${text}T00:00:00Z`);
exports.weekday = date => date.getUTCDay();
