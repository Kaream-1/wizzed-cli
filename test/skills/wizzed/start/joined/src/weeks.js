'use strict';
const { day, weekday } = require('./vendor/tiny-date');

const DAY = 24 * 60 * 60 * 1000;
// The Monday on which the week of this day begins.
const monday = date => new Date(date.getTime() - (weekday(date) - 1) * DAY).toISOString().slice(0, 10);

function read(text) {
  return text.split(/\r?\n/).filter(Boolean).map(line => { const [date, name, hours] = line.split(' '); return { date: day(date), name, hours: Number(hours) }; });
}
// { "2026-01-05": 22.5, … }: the hours of each week, under its Monday.
function weeks(entries) {
  const sum = {};
  for (const e of entries) { const key = monday(e.date); sum[key] = (sum[key] ?? 0) + e.hours; }
  return sum;
}
module.exports = { read, weeks };
