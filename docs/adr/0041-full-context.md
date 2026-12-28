# 41. A full context hands over by itself

28 December 2026, work package WP2.20 (R4-67). The specification stays the source. It builds on the usage guard of [0038](0038-usage-guard.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `adapters/<id>/index.js`, `guard.size(record)` | How many tokens the context holds while a turn runs, or null | Null also when the turn is at its end, and whenever the record says nothing. An adapter may leave it out; then nobody is told |
| `guard.successor` | One sentence: how a session of this agent starts a new one | An adapter may leave it out; then the person gets one line to paste |
| `context` in the state of a session | Null below the first size, else `{ handed }`, the size at the last word to hand over | Only `core/guard.js` reads it |
| `guard.context` in `schema/defaults.json` | The three sizes | The numbers of the owner, from their own guard that did this before |

## Decisions
- **No new process and no new hook.** The process that stands beside a working session for the limit also looks at its record, and only when that has changed.
- **It reads the end of the record.** A record can hold hundreds of megabytes. 128 kB from the end are nearly always enough; at most 8 MB are read.
- **The limit goes first.** The size is looked at only after a reading of the usage that found room. So there is one text, not two.
- **A session at rest is not woken.** The event at the end of a turn takes a moment to arrive. So an answer that ends the turn does not count, nor does one after which the person stopped the turn. The next turn hears it.
- **Only a clear fall of the size counts as a shortened conversation:** below the first size both words come again; between both sizes a fall by one further step lets the word to hand over come again.
- **A new session, never a copy.** A copy would take the full context with it.
- **The person's own way counts first.** Projects and people have their own rules for a handoff, and the text names them before its own.
- **No warning after a long rest.** It was looked at and refused by the owner: a message of a person is never held back.

## Tried with the real program
28 December 2026, Claude Code 2.1.356 on Windows, as in 0038: a server on the same computer in place of the model, which reported invented sizes. Three rounds of `node Tools/try-guard.js full`, all with the same result. The seconds are those of the first round.

| What the model reported | What happened |
|---|---|
| 170,000 with its third step (12 s) | The note came right after that step (14 s), and the turn went on |
| 280,000 with its seventh step (22 s) | The word to hand over came right after that step (25 s). The turn ended (26 s). Nobody typed |

## Not proven
- **A real model.** The program gives our text as a notice of its own, with the words that it does not come from a person and is no approval. Whether a real model starts the new session after that is open. An order of the person in the instructions of the agent, that says the same, gives it the approval.
- **The desktop app.** The tool that starts a session exists only there, and the trial had no such tool.
- Other systems than Windows, and other versions.
