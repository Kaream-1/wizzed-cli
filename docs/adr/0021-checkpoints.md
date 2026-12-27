# 21. Checkpoints, what a session did, and a planned change of session

27 December 2026, work package WP2.12 (R4-31, R4-32, R4-33, R4-34, assumption A10). The specification, sections 3.6, 3.7, 3.10 and 4.1, stays the source. It builds on [0018](0018-watched-run.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/checkpoint.js` | `save`, `newest`, `offered`, `restore`, `removeOld`, `treeOf` | The only place that writes under `refs/wizzed/`. A checkpoint proves nothing and is never pushed |
| `core/watch.js` | `watch` → `{ signal, settle, end }`, `readAll`, `LIMITS` | Stands beside one session. The only place that decides when a session is changed |
| `core/activity.js` | `of` → the counted facts for the journal | No conversation, no output, no complete command line. Which files changed, Git says |
| `core/decisions.js` | `readAll` | Reads the decision records of a project, the oldest first |
| `adapters/<id>/index.js` | `follower()` → `{ read(text), said() }` | Translates the output of a session while it runs. Without it everything is `unavailable` |
| `core/session.js` | `beside`, the outcome `changed` with exit code 0 | `beside` can end a session early. `changed` is no failure |
| Journal | Actions `checkpoint` and `activity`; notes of `record` with the key `change@<n>` | `change@<n>` counts for one version of the package file, over all claims |

## Decisions
- **An index of its own.** `wz` copies the index, adds everything to the copy and makes a commit from it. Branch, index, files and `git status` stay as they are.
- **Only if something is new.** A checkpoint is made if the files differ from the last one or, without one, from the last commit. So a session that commits everything leaves none.
- **The one before stays reachable** as the second parent. What was saved once is not lost because the session deleted it later.
- **What a session wrote does not run for a checkpoint.** Hooks and the file monitor are off, and a filter that was not in the settings of the project before the session is taken back, for every command of Git that looks at files. `git write-tree` is one of them: it reads files again that are as new as the index. After a break only the checksum of the earlier settings is known; if it differs, no filter of the project runs. A filter from a file that the settings include is always taken back. Filters of the person's own settings stay. Without this a session could start a program with the rights of `wz`. What a session changes in the moment between the look at the settings and the save is not caught. This holds for checkpoints only: other commands of `wz`, such as `git status` in a worktree, still use the filters that stand there.
- **It comes back by itself only in one case:** the worktree is gone, and the branch still stands where the checkpoint was made. Otherwise two states of one file are a question, and `wz` only names the command that compares them.
- **The present command ends first.** The step ends only while no tool is at work. `wz` saves, looks once more whether a tool began since, and then ends the session.
- **A save that runs is not cut off.** On Windows, ending the programs of a session also ends those that `wz` runs beside it. The first real run showed it: a `git` of a checkpoint was ended, and a warning named a fault that was none. Now `wz` waits for the save first, 10 seconds at most.
- **What passes the fast checks becomes a commit,** with the name of the owner in Git, if every file belongs to the package. The rest stays in the worktree, and the next session is told so.
- **The recovery looks again before the next session,** and stops if somebody else changed what the package stands on. It writes a new record only then.
- **No further session for a package that is lost.** With a coordination repository ([0017](0017-claims-between-devices.md)) `wz` looks before each change whether this device still holds the package.
- **The new session begins empty.** It gets a new packet from Git, evidence and records. The old conversation is not continued, because that would bring back the full window.
- **The fourth change stops the package,** with exit code 4. A new start is refused too, until the file of the package changes. The class F4 with its diagnosis comes with WP2.06.
- **The size of the window comes from the manifest** (`contextWindow`) until the session ends, because the program tells it only then.
- **A name of a program is written down only if it is on the search path.** Everything else is `other`, so a key can never look like the name of a program.
- **Whoever says "finished" where a check says the opposite** appears in the packet as a contradiction, with both sources, and nowhere else.
- **A decision with a topic replaces the earlier one with the same topic:** `Decision (storage): …`. Without a topic both stay, because `wz` does not guess that two sentences mean the same. A decision whose commit was taken back is gone.
- **`Failed:` in a commit message** tells the next session what did not work. Taken back commits, failed final checks and the owner's reasons for a "no" count as well.
- **Removed 14 days after the decision:** an accepting or rejecting record, or the merge. Without either, a checkpoint stays. A squashed merge without a record cannot be recognised.

## Measured
Windows, 27 December 2026. The cases of the tests run against a stand-in for the agent.

| Tried | Result |
|---|---|
| Ten points with changed, new, deleted, renamed, staged, ignored and binary files (R4-31) | After each, the checkpoint held exactly the files of the worktree. Status, index and branches stayed the same byte for byte |
| `wz` ended by force, then the worktree deleted | The next run brought the file back, and the package was finished |
| A package that needs two changes, one that needs a fourth (R4-33) | Finished with three sessions, each part in exactly one commit. The other one stopped with exit code 4 |
| **Assumption A10, with the real program:** Claude Code 2.1.356, five tiny sessions | Every step tells its tokens. The size of the window stands only in the last event. An announced compaction began 6 to 7 seconds later |
| **A planned change with the real program:** model `sonnet`, a share of 3 % instead of 70 %, a package with two parts and a log to read | Two changes, three sessions of 67, 35 and 53 seconds, 348 seconds in all. Both parts have one commit each. The second and third session found them finished and changed nothing |
| Its packets | 572 and 609 tokens |

In the real run `test/person.js` said yes in place of a person, and stand-ins took the place of the two scanners.

## Limits
- **Ignored files are not saved.** Neither is what lies outside of the worktree.
- **A checkpoint stays on this device.** If the disk is lost, it is lost. Whether a project may send them to its own private repository is open (Specification, section 13).
- **A checkpoint was not scanned for secrets.** `git push --mirror` by hand would send it.
- **If the computer loses power, up to five minutes are lost.**
- **After a run that was ended by force,** the settings of Git are taken as they are. That a session changed them is noticed only by the run that it worked in ([0018](0018-watched-run.md)).
- **Only one agent was tried.** Assumption A10 holds for Claude Code. Others follow in Phase 4.
- **A compaction that begins in the middle of a command** is not prevented. The session is changed after it, and the journal counts it.
- **The share of 70 %, the five minutes and the three changes** are proposals. The journal of the first ten packages decides.
