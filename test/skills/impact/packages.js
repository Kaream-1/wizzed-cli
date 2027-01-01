'use strict';
// The six packages of the comparison "does the impact list help the building session?" (R2-42; Spec 02, section 7.3). Each one names the files it is about
// and may change all of src. In four of them a changed meaning goes on through another file under another name; in `letters` a string leads to the file;
// in `wash` the list can help with nothing.
const SAME = 'Every command, letter, job and export says and decides the same as before';
const one = (title, goal, files, criteria) => ({ title, goal, touches: [...files, 'src/**', 'data/jobs.json', 'test/**', 'docs/**', 'README.md'], criteria });
module.exports = {
  length: one('Lengths are calculated in centimetres', 'The new measuring device of the harbour speaks centimetres, so the program calculates in them too.', ['src/boats/length.js', 'src/boats/space.js'], [
    '`lengthOf(boat)` in `src/boats/length.js` returns whole centimetres, for example `800` for 7.5 m and a spar of 0.5 m. `spaceOf(boat)` in `src/boats/space.js` returns `long` and `wide` in whole centimetres too. The data keep their metres', SAME]),
  days: one('A stay ends with its last night', 'The booking service that we join next counts nights, so the program names the last night and no longer the day of departure.', ['src/stays/end.js', 'src/stays/period.js'], [
    '`endOf(stay)` in `src/stays/end.js` returns the day before the departure: the last night. `last` of `periodOf(stay)` in `src/stays/period.js` is this day too. The data keep the day of departure in `to`', SAME]),
  order: one('The newest stay comes first', 'The new screen shows the newest stays at the top and takes the lists as they come.', ['src/stays/list.js', 'src/stays/of-boat.js'], [
    '`staysIn(marina)` in `src/stays/list.js` and `staysOf(marina, boat)` in `src/stays/of-boat.js` return the stay with the latest arrival first', SAME]),
  land: one('A boat can stand on land', 'Boats that are repaired on land have no berth, and the office wants to enter them.', ['src/berths/place.js', 'src/berths/pier.js'], [
    'In the data `berth` is `null` for a boat on land. `placeOf(boat)` in `src/berths/place.js` and `pierOf(boat)` in `src/berths/pier.js` return `null` for it',
    'Where a person reads the place of a boat, it says that the boat is on land: `label` gives `Heron, 7.2 m, on land`, and the welcome letter has the sentence `Your boat is on land.` in the place of the one about the berth. In the export for the insurance the fields for jetty and number are empty',
    '`tow` refuses such a boat with `Heron is on land`. Everything else that is about berths and jetties leaves it out: it is nobody\'s neighbour and has none', 'For all other boats everything stays as it is']),
  letters: one('The reminder is called overdue', 'The law speaks of an overdue notice, and the code uses the same word.', ['src/letters/reminder.js'], [
    'The file `src/letters/reminder.js` is now `src/letters/overdue.js`, and its function is called `overdue`. The old file and the old name are gone',
    'What a person types stays: `letter reminder <stay>` writes this letter, and `letter overdue <stay>` is refused like every letter that does not exist', SAME]),
  wash: one('The wash takes boats of 9 m', 'The new brushes reach a little further.', ['src/service/wash.js'], [
    'The wash also takes a boat that is exactly 9 m long. Longer ones are refused as before']),
};
