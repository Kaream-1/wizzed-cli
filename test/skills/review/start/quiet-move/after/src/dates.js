'use strict';
const DAY = 24 * 60 * 60 * 1000;

// The day n days after a day.
const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

// How many days lie between two days. Negative if the second is earlier.
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

module.exports = { addDays, daysBetween };
