'use strict';
// Keeps who worked how long. One file, so that nothing is lost when the program ends.
const fs = require('fs'), path = require('path');
module.exports = folder => {
  const file = path.join(folder, 'hours.json'), all = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  return {
    add(entry) { if (all().some(e => e.name === entry.name && e.day === entry.day)) return false; fs.writeFileSync(file, JSON.stringify([...all(), entry])); return true; },
    // What was taken away.
    remove(name, day) { const gone = all().filter(e => e.name === name && e.day === day); fs.writeFileSync(file, JSON.stringify(all().filter(e => !gone.some(g => g.name === e.name && g.day === e.day)))); return gone; },
    of: name => all().filter(e => e.name === name),
    month: month => all().filter(e => e.day.startsWith(month)).map(({ name, day, hours }) => ({ name, day, hours })),
  };
};
