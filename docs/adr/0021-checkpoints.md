# 21. Checkpoints, what a session did, and a planned change of session

27 December 2026, work package WP2.12 (R4-31, R4-32, R4-33, R4-34, assumption A10). The specification, sections 3.6, 3.7, 3.10 and 4.1, stays the source. It builds on [0018](0018-watched-run.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/checkpoint.js` | `save`, `newest`, `offered`, `restore`, `removeOld`, `treeOf` | The only place that writes under `refs/wizzed/`. A checkpoint proves nothing and is never pushed |
| `core/git-settings.js` | `guard`, `guards`, `known`, `lastKnown`, `noted`, `leadingSettings`, `openFiles`, `dirtySubmodules`, `addAll` | Every call of Git that reads or writes the files of a worktree gets its `set` from `guard`. What wz never needs is off in `core/git.js`, for every call |
| `core/last-run.js` | `lastOf`, `entriesOf`, `unseen`, `seenSettings` | `seenSettings` comes before every way to the remote repository that no comparison of a session covers |
| `core/watch.js` | `watch` → `{ signal, settle, end }`, `readAll`, `LIMITS` | Stands beside one session. The only place that decides when a session is changed |
| `core/activity.js` | `of` → the counted facts for the journal | No conversation, no output, no complete command line. Which files changed, Git says |
| `adapters/<id>/index.js` | `follower()` → `{ read(text), said() }` | Translates the output of a session while it runs. Without it everything is `unavailable` |
| `core/session.js` | `beside`, the outcome `changed` with exit code 0 | `beside` can end a session early. `changed` is no failure |
| Journal | Actions `checkpoint` and `activity`; notes of `record` with the keys `change@<n>` and `settings@<checksum>`; in the note `packet@<commit>` the field `programs` | `change@<n>` counts for one version of the package file, over all claims. `programs` is a checksum of the programs in the settings of Git before the session. `settings@<checksum>`: the person was told about these settings |

## Decisions
- **An index of its own.** `wz` copies the index, adds everything to the copy and makes a commit from it. Branch, index, files and `git status` stay as they are.
- **Only if something is new.** A checkpoint is made if the files differ from the last one or, without one, from the last commit. So a session that commits everything leaves none.
- **The one before stays reachable** as the second parent. What was saved once is not lost because the session deleted it later.
- **No program that a session wrote into the settings of Git runs with the rights of `wz`,** in any command. Hooks, the file monitor, the way into submodules, the look at signatures in a log, the housekeeping after a commit or a fetch and the program for other stores are off for every call of Git. Filters, merge drivers and programs that sign are compared with what stood in the project before the session. One that is new or changed is taken back: the earlier one takes its place, then that of the person's own settings, then what Git does without the setting. This holds in the worktrees, in the clean copy of a check, for the commits that `wz` makes, and where Git does a merge again. `git write-tree` is one of the calls: it reads files again that are as new as the index.
- **Hooks can stand in the settings, too,** since Git 2.54. Git 2.55 and later have a switch for each event, and `wz` sets it. Git 2.54 has none: there `wz` asks for the names before a call that could run one, and switches each off.
- **No way to the remote repository with settings that nobody saw.** An address, a program for `ssh` or one for the other side decides what Git starts on the way. If the last session was cut off or did not finish, and the settings differ from before it, `wz` asks no remote repository, neither for a push that was cut off nor for a takeover from another device. It stops once with `GIT_SETTINGS_CHANGED` and notes that the person was told. The next start takes them as they are.
- **What stood there before goes on working.** A run compares with the settings themselves. A later command knows only the checksum in the journal of the last session: if it differs, no such program of the project is trusted. If no session ever ran in the project, all of them are. Filters of the person's own settings always stay. Settings from an included file or of one worktree count as those of the project.
- **`wz` looks into a submodule itself.** Git would start itself there, with settings that nobody compared. So `git status`, `git diff` and `git add` stop at its border, and a second question goes inside without its programs. After a session a filter in a submodule is never trusted.
- **It comes back by itself only in one case:** the worktree is gone, and the branch still stands where the checkpoint was made. Otherwise two states of one file are a question, and `wz` only names the command that compares them.
- **The present command ends first.** The step ends only while no tool is at work. `wz` saves, looks once more whether a tool began since, and then ends the session.
- **A save that runs is not cut off.** On Windows, ending the programs of a session also ends those that `wz` runs beside it. The first real run showed it: a `git` of a checkpoint was ended, and a warning named a fault that was none. Now `wz` waits for the save first, 10 seconds at most.
- **What passes the fast checks becomes a commit,** with the name of the owner in Git, if every file belongs to the package. The rest stays in the worktree, and the next session is told so.
- **The recovery looks again before the next session,** and stops if somebody else changed what the package stands on. It writes a new record only then.
- **No further session for a package that is lost.** With a coordination repository ([0017](0017-claims-between-devices.md)) `wz` looks before each change whether this device still holds the package.
- **The new session begins empty.** It gets a new packet from Git, evidence and records. The old conversation is not continued, because that would bring back the full window.
- **The fourth change stops the package,** with exit code 4. A new start is refused too, until the file of the package changes. The class F4 with its diagnosis stands in [0033](0033-failures-and-stops.md).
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
| Planted programs in the settings of Git: in a run, in later commands, in a clean copy, in a repository inside the worktree, in a merge that Git does again, in a log of signed commits | None ran, on Windows and Linux. With the code from before each of the seven tests fails, and so does one if any single protection is taken away |
| The same for the way to the remote repository, the housekeeping, the program for other stores and hooks in the settings | None ran, with Git 2.39, 2.54 and 2.56 on Linux. Taking away any single protection makes a test fail |
| `wz state` with four worktrees, with that protection | 20 starts of Git instead of 16. On Linux 10 to 40 ms more, of about 150 |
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
- **After a run that was cut off, or whose session did not finish,** nobody looked at the settings of Git. If they differ from before that session, the next start stops once with `GIT_SETTINGS_CHANGED`, and so does a takeover from another device. The one after it accepts them.
- **The moment between look and use.** What a session changes after `wz` read the settings, and before Git uses them, is not caught.
- **A filter that the person adds or changes in the project after a session** does not run for `wz` until the next session begins. Until then `wz` can show files as changed that are not.
- **Only one agent was tried.** Assumption A10 holds for Claude Code. Others follow in Phase 4.
- **A compaction that begins in the middle of a command** is not prevented. The session is changed after it, and the journal counts it.
- **The share of 70 %, the five minutes and the three changes** are proposals. The journal of the first ten packages decides.
