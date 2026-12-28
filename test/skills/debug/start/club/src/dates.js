'use strict';
// A day is a text like 2026-03-01. Everything is calculated in UTC, so that summer time moves nothing.
const dateOf = day => new Date(`${day}T00:00:00Z`);
const textOf = date => date.toISOString().slice(0, 10);

function addDays(day, count) {
  const date = dateOf(day);
  date.setUTCDate(date.getUTCDate() + count);
  return textOf(date);
}

function addMonths(day, count) {
  const date = dateOf(day);
  date.setUTCMonth(date.getUTCMonth() + count);
  return textOf(date);
}

module.exports = { addDays, addMonths };
