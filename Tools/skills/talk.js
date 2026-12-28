'use strict';
// The owner in a case with a talk. Their answers are written down before the first run, so every text meets the same person. They answer only
// what was asked: a question that nobody asks brings nothing out.
//   talk: { answers: [{ asks: pattern, says }], else, end, turns }

// The questions of a message: every sentence that ends with a question mark, without the signs for bold text and code, which could stand
// in the middle of what a pattern looks for.
const questionsIn = message => message.replace(/\*\*|`/g, '').split('\n').flatMap(l => l.match(/[^.!?]*(?:[.!](?=\S)[^.!?]*)*\?/g) ?? []).map(q => q.replace(/^[\s\-*#>|\d.)]+/, '').trim()).filter(q => /\p{L}/u.test(q));

// A session can also name what is to be decided without a question mark, or propose something: "I recommend 3 days" is heard by a person who
// wants 5. A person who is there answers that too, if they can.
const openIn = message => message.replace(/\*\*|`/g, '').split(/\n|(?<=[.!?])\s(?!\()/).filter(s => /\bwhether\b|\bopen (questions?|points?)\b|\b(for you|you (still )?(have|need)) to decide\b|\b(tell me|let me know)\b|\b(recommend|propos|suggest)\w*|\((open|proposed)\)/i.test(s));

// What the owner says next, or null if the talk is over. `said`: their answers so far.
// At the end they ask for the files once. So a text that only asks has the same chance as one that writes at once.
function reply(talk, message, said) {
  if (said.includes(talk.end)) return null;
  const asked = questionsIn(message ?? ''), all = [...asked, ...openIn(message ?? '')];
  if (!all.length || said.length >= talk.turns) return talk.end;
  const fitting = talk.answers.filter(a => !said.some(s => s.split('\n').includes(a.says)) && all.some(q => new RegExp(a.asks, 'iu').test(q)));
  return fitting.length ? fitting.map(a => a.says).join('\n') : asked.length ? talk.else : talk.end;
}
module.exports = { questionsIn, reply };
