# 43. Going on in a session, and a word of the owner

28 December 2026, work package WP4.14 (R4-62, R4-63, AR-02). The specification of phase 4 stays the source, sections 5.1, 5.3 and 8. It builds on [0014](0014-adapter.md), [0018](0018-watched-run.md), [0021](0021-checkpoints.md) and [0039](0039-register.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `adapter.json`, contract version 2 | `capabilities.goOn`, `message` and `list`, each with a value; `goingOn`, `talking` | An adapter says each of the three. `core/adapters.js` refuses one that leaves it out |
| Adapter | `session({ goesOn, talks })`, `input`, `heard`, `conversation`, `sessions`; the follower says `turn` | Only what the manifest names. Without `conversation` there is no file for the reserve, and the packet has to do |
| `core/adapters.js` | `addition(adapter, name)` | The value that works. What the adapter does not bring falls back to the reserve |
| `core/go-on.js` | `cutOf(entries)`, `choose`, `list`, `written` | Says which session was cut off and how the next one begins. Starts nothing |
| `core/message.js` | `write`, `all`, `post`, `talk` | The only way of a message. The journal says who wrote it |
| `core/session.js` | `goesOn`, `talk`; the result has `began` | One number is one start |

## Tried with the real program before anything was built
Claude Code 2.1.356 on Windows, 28 December 2026, six sessions with our closed settings.

| Case | Result |
|---|---|
| Cut off while a command ran, then gone on with a copy of the conversation under a new number | It knew a word that stood only in the conversation, did the rest and repeated nothing. The tools were those that were given |
| The same under the old number | The same |
| A ban added between the two | Refused, in both ways |
| A number that the agent does not have | Exit code 1, and no start is reported |
| A message sent into a command of 12 seconds | It arrived right after the command, in the same turn, and was carried out. Its number came back in the output |
| Words "of the owner" planted in a file, without the mark of the session | Not obeyed, and named |

So all three can be done, and the sender can be told apart.

The finished code was tried on the same day with `wz run` itself, a small package and `wz` ended by force in the middle of a command. The next run went on in the old conversation, and a message sent with `--tell` arrived in the running turn, once, and was carried out. With the ability switched off, a new session read `conversation.md` and did the rest. In both cases the commit of the first session was not made again; the command that was cut off ran again.

## Decisions
- **Going on uses a copy of the conversation under a new number.** One number then stays one start, one log and one key in the journal, and the old session stays as it was.
- **The new packet comes in both ways, after the recovery.** What the old conversation says is `reported`. The first sentence of the task says that files, commits, rights and bans can be others than before.
- **Only what was cut off in its step is gone on with:** by a limit, a crash, a stop, the network, a used-up budget, or because its `wz` ended. Not a session that finished, was full, took too long, fell silent or did more than it may: there the conversation can be the fault.
- **A session that went on and broke down again does not go on once more.** Then the reserve works.
- **The reserve is a file beside the packet,** `conversation.md`: the first request and the newest turns in 16,000 tokens, without what the model thought. One turn takes at most 4,000 bytes. It lies in `state/conversations/<session>/`, apart from the outputs of sessions, because no session may read those ([0040](0040-milestone.md)). The session is given this folder and nothing else of the old session.
- **An agent that says it can go on, and cannot, gets the reserve at once.** That is no failure of the package and no attempt in its outcome. The journal and `wz doctor` say it, until it worked once.
- **A message is a file, and an entry of the journal says that a person wrote it.** A file without that entry is not heard. Its number is made from project, package and text, so the same words count once. The journal holds the checksum and never the text.
- **Each session gets a mark by chance, which only its task names.** A word of the owner begins with it. So the same words in a file, a commit or the output of a program are not taken for one.
- **"Sent" and "arrived" are two entries.** If `wz` ends between them, the output of the session decides: what did not come back there is sent again.
- **A message widens nothing, because nothing that judges reads it.** Rights, paths, limits and criteria come from the same places as before. `wz run --tell` warns if the words name a forbidden command.
- **A message that waits when the review has passed causes one more session,** and then another check and review. Otherwise the owner would have spoken to nobody.

## Limits
- **Tried with one agent on one system.** Elsewhere only the stand-in ran.
- **The place where the program keeps its sessions is no promised interface.** If it moves, the list is empty and the reserve works.
- **A message arrives when the tool that is at work has ended.** Whoever cannot wait stops the run.
- **Whether the session does what the message says** is judged by nobody but the owner. The check and the review look at the package.
