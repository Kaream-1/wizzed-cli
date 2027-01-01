// For the lawyer: the letters to all who have not paid.
const { reminder } = require('../letters/reminder.js');

exports.overdue = marina => marina.stays.filter(s => !s.paid).map(s => `${s.id};${reminder(marina, s)}`).join('\n');
