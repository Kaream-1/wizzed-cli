# 13. What a change affects

25 December 2026, work package WP1.11 (R2-40, R2-41). The specification, section 5.9, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/impact.js` | `impactOf(at, files, { cwd, env, signal })` | The only place that asks an impact engine. It names none |
| `adapters/impact/<engine>.js` | `env(data)`, `update({ run })`, `ask({ run, data, files, all })` | Translates one engine. `index.js` there lists the wrappers by the name of the engine in `engines.json`. Both functions throw if there was no answer |
| `core/files.js` | `withLock(name, work, wait)` | A longer work locks a name of its own, not that of the project |

A tool of the project itself needs no wrapper. Its commands stand in the profile, get the files as further words, print the form of section 5.9, and find in `WZ_IMPACT_DATA` the folder for their data.

## Decisions where the specification is silent
- **The engine says who is a user; the steps are counted by the wrapper** from the links in the engine's data. Asking the engine depth by depth costs 4 to 8 processor seconds for each depth. If no link shows the way, `steps` is `null`: the user is still named.
- **`unread` names files,** not patterns. The engine leaves files out without a word, also JSON files of a form that it does not know. So every file of Git without a place in its data is named.
- **Half an answer is no answer.** If the output does not have its known form, if the engine answers for another file, or if it kept older data ("refusing to overwrite"), the result is `not_run`. An empty list would look like "nobody uses it".
- **Reasons:** `missing_need: <name>`, `timeout`, `blocked_by_earlier_failure`, `stopped_by_person`. All end with 4 and `IMPACT_NOT_RUN`. If only some of the files cannot be read, the others are answered and `IMPACT_UNKNOWN` is a warning.
- **Data for each worktree,** in `state/impact/<project>/<key>/`, because each shows another state. The next question removes the data of a worktree that is gone. Two questions at once in one worktree wait for each other.
- **Only files can be asked, not functions.** The specification allows a function with its file; nothing needs it yet.
- **Nothing is stored as evidence.** The output of the engine is in `logs/`.

## The engine started itself again without its isolation
`wz` starts Graphify so that it loads no code from the project. Its command `update` starts itself a second time if the variable `PYTHONHASHSEED` is not set, and loses the switches for that. **A folder `graphify/` in a project then ran in place of the engine.** The tests found it with planted files.

Its entry in `engines/engines.json` now sets `PYTHONHASHSEED=0`, so there is no second start, and `PYTHONSAFEPATH=1`, which protects a second start for another reason. T2-41 plants four such files and proves that none of them runs.

## It repaired its own old files in the project
At every start Graphify looks for skills and plugins that an older version of it installed for agents, and rewrites them. The skills lie in the home folder of the user, which it does not see: it has a home folder of its own. **But it also changed `.opencode/` in the project.** The test on Windows led there: Graphify asked for the name of the computer, to find out for which system it should write.

The entry now sets `GRAPHIFY_NO_AUTO_REFRESH=1`. T2-41 plants such a file and compares the whole project before and after.

## Accepted by the owner on 25 December 2026
The three variables stand in the entry of the engine, brought in by `engines/renew.js`, with the same files and checksums as before. So every start is protected, also a check of a project that names `wz:impact` as its command.

## It does not connect
T2-41 records every use of the network and every started program, also in the processes that the engine opens for itself, on Windows and on Linux. The recorder sees a planted connection.

| | Windows | Linux, computer without network |
|---|---|---|
| Connections, address lookups | None | None |
| Started programs | Git, once | Git, once |
| Answer | Right | Right |

On Windows, Python asks the system once for the name of the computer. The name does not leave the program. On some computers it also asks the shell for the version of Windows (`ver`). This closes the open point of [ADR 6](0006-engines.md).

## First use: Wizzed's own repository
A clone with 1,043 files, 25 December 2026, Windows, while other work kept the computer at 100 %. So the times are the upper end.

| | |
|---|---|
| First update | 112 seconds |
| Update without a change | 28 seconds |
| Question | 8 to 15 seconds for each file |
| Data | 28 MB |

**Compared with every `require` in the code,** over any number of steps:

| File | True users | Named | Missed | Wrongly named |
|---|---|---|---|---|
| `core/git.js` | 41 | 41 | 0 | 0 |
| `core/paths.js` | 83 | 83 | 0 | 0 |

One of these 124 distances was too large (5 instead of 3). Seven and three documents with links were named too, and nine old copies in `Archive/`: true, but of no help.

**Not read: 40 files,** among them `schema/defaults.json`, `engines/engines.json`, all schemas and `wizzed.json`. For these `wz` says "not known", never "no user".

**For work on Wizzed:** worth a question before a change to a part that others share. Too slow to ask before every edit.

## What it does not see
- A use through a string, for example a name that is put together while the program runs.
- A file that is started as a program. Of the 51 test files of Wizzed, 33 start `wz` or a sample project with it, and so depend on `core/git.js`. The answer names 20.
- A use from outside the project, and a mention in a comment or a setting. In a document it sees links.
- Every file that stands under "Not read".

## Limits
- **Every start of the engine compiles it again:** 7.7 processor seconds instead of 4.3 for a small question. Compiled files would have to lie outside its checksum, and nobody would notice a changed one. So they are not kept.
- **Each file of a question is one start of the engine.** Several files take that much longer.
- Not tried in a real project yet.
