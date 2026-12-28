'use strict';
const DEFAULTS = { low: 5 };

// A count comes as a word from the command line.
function countOf(word) {
  if (!/^[1-9]\d*$/.test(word ?? '')) throw new Error(`"${word ?? ''}" is not a whole number from 1 up`);
  return Number(word);
}

const find = (room, name) => room.items.find(i => i.name === name);

function add(room, name, word) {
  if (!name) throw new Error('Which item?');
  const count = countOf(word);
  let item = find(room, name);
  if (!item) { item = { name, count: 0 }; room.items.push(item); }
  item.count += count;
  return item;
}

function take(room, name, word) {
  const count = countOf(word), item = find(room, name);
  if (!item) throw new Error(`There is no ${name}`);
  if (count > item.count) throw new Error(`Only ${item.count} of ${name}`);
  item.count -= count;
  return item;
}

const list = room => room.items;

const low = room => room.items.filter(i => i.count < { ...DEFAULTS, ...room.settings }.low);

module.exports = { countOf, find, add, take, list, low };
