# 38. The usage guard

28 December 2026, work package WP2.17 (R4-59). The specification stays the source. It builds on [0014](0014-adapter.md), [0027](0027-guide.md) and [0032](0032-early-warning.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/guard.js` | `guard(adapter, event, outside)` → the text for the session or null; the command `wz guard` | Knows no agent. `outside` is the clock and the reading, for tests |
| `core/guard-place.js` | `place(release)`, `look(release, agents)` | `place(null)` takes the entry out. The only place that writes into settings of an agent |
| `adapters/<id>/guard.json` | The entry of the release, as it stands in the settings | Data, so that a step back knows whether the older release has a guard |
| `adapters/<id>/index.js` | `guard`: `file`, `look`, `put`, `foreign`, `read` | An adapter without it is named by the doctor. The names of events stand only here |
| `.wizzed/state/guard/<agent>/` | `reading.json`, one file for each session, marks in `unwatched/` | Only `core/guard.js` reads it. If it is lost, the guard begins anew |

## Decisions
- **One process beside each session, and it watches first.** A question at every tool call would start a program each time. The process reads the usage, all sessions share one reading, and it reads less while the plan is little used and not at all while the session rests.
- **It wakes a session by ending.** The agent offers that a program in the background wakes its session, also a resting one, by its exit code 2. So the watching process ends at the limit, and the next one, started at the end of the turn, waits for the reset by the clock.
- **Every fault is silent.** The line in the settings makes the exit code 2 only from an answer. Without `wz`, with an older `wz` or after a crash nothing happens.
- **A mark brings the next process.** The documentation does not say which event follows a wake-up. In the trial below it was the same one as after a message of a person, and that starts a process too. Because nobody promises it, a woken session also gets a mark, and its next tool call starts a process. Without a mark that line ends before it starts `wz`.
- **When the limit cuts a session off,** the agent ignores what its hook answers then. A process that already runs does the waiting.
- **A time that cannot be right counts as missing.** Then the length of the window counts. Every 30 minutes the guard looks for room all the same, which also covers another account. If the usage stays unreadable for 30 minutes after the reset, the session goes on: a try costs little, and standing still costs the night.
- **A person goes first.** If they went on by themselves, nobody is woken. The text after the reset says to do nothing if the person had said stop.
- **It runs in the folder of the user.** A program that runs for days in a worktree would keep that from being deleted.
- **Never a second guard.** A foreign one is known by the words "usage guard" or a limit of usage, rate or plan in a command of the settings. Ours is then not placed, is silent, and the doctor says so. A foreign guard under another name is not noticed.
- **Only our entry changes.** It is known by the comment at its end. Indent, line breaks, the mark at the start and the rights of the file stay, a link stays a link, and the file is compared once more before it is replaced. A file of another form is not touched.
- **`wz-install --remove` leaves the folder `.wizzed`,** because it holds evidence.

## Tried with the real program
28 December 2026, Claude Code 2.1.356 on Windows, with its input held open, as a program does that shows sessions. The installer placed the guard in a temporary profile. A server on the same computer answered in place of the model, and a stand-in told the usage. Three rounds of both cases, all with the same result. The seconds are those of the third round; the reset was set 40 seconds after the limit.

| Case | What happened |
|---|---|
| The limit is reached during a turn | The text to save came in the middle of the turn, right after the tool call that was running (14 s). The session saved and ended its turn (16 s). The reset came at 40 s, and at 42 s the session went on. Nobody typed |
| The service refuses in the middle of a turn | The turn ended with `StopFailure` and `rate_limit` (20 s). The reset came at 59 s, and at 61 s the session went on. Nobody typed |

- After every wake-up came `UserPromptSubmit`, also in the middle of a turn. While the woken turn ran, a new process stood beside the session.
- After the end of the session no process was left.
- `node Tools/try-guard.js` repeats it ([develop](../develop.md#the-usage-guard)).

## Not proven
- **A real model.** The one in the trial obeys fixed rules. The program gives our text as a notice of its own, with the words that it does not come from a person and is no approval. Whether a real model goes on after that, and how well it saves, is open.
- **A real limit of a plan.** The trial used an invented key, and its server refused with a plain 429. A session that is signed in with a plan can show the limit in another way.
- **Other places:** the screen of the program in a terminal, other systems than Windows, other versions, and a wait of hours instead of a minute.
- A session that is started for one answer only ends its programs with it, so there the guard cannot wait.
