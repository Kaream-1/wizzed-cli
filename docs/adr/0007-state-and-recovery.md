# 7. The state of a project and the recovery

25 December 2026, work package WP1.13 (R4-26 to R4-30). The specification, sections 5.12 to 5.14, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/claim.js` | `readClaim`, `claimsOn`, `allClaims`, `takeClaim`, `releaseClaim`, `caller` | Until WP1.13 this was `core/state.js` |
| `core/journal.js` | `append(where, entry)`, `around(where, entry, work)`, `readAll(project)` | `around` writes the intent before `work` starts and the result after it. Every action that changes something outside goes through it |
| `core/history.js` | `heads`, `worktrees`, `commits`, `trees`, `differ`, `packageFiles` … | The only place that asks Git for the state. Each function takes a whole list and starts Git once or twice, however long the list is |
| `core/state.js` | `rebuild(at, { claiming, holder })` → packages, differences, `judge(package, commit)` | Reads only. No cache: each answer is worked out from the sources |
| `core/recovery.js` | `write`, `ensure(at, claim)` | `ensure` belongs before every command that writes evidence |
| `core/check.js` | `recorded(at, claim, kind, run)`, `inCleanCopy(at, commit, checks, record)` | `recorded` is `ensure` and the journal around a run of checks |
| `core/resume.js` | the commands `wz claim` and `wz state` | |

New optional fields in version 1 of the formats: `process` in a claim and in a journal entry, `repeated` in an evidence record.

## How the state is worked out
- **Which commits belong to a package:** the first-parent line from a commit with evidence, a release or the head of a held claim, down to the start of the claim or to the target branch of that time. Commits that came in with a merge of the target are not counted. An answer can adopt a commit. If `wz` ended between the claim and its journal entry, the recovery record tells where the work began.
- **A proof** is one commit at which every criterion passed in a clean copy and no check that ran for this package failed. A failed check of another package at the same commit does not count against it. A criterion that no check proves keeps the package unfinished.
- **A proof is compared by content, not by ancestry.** It holds for a commit if every file that belongs to the package is the same there.
- **Work that was moved keeps its owner.** After a rebase, author, time and message tell whose commit it is; a squash merge is known because its files are the same. This says whose work it is, never that it is proven.
- **A later final check of another package renews a proof** if it ran the same checks, the work was in that commit, and it was not taken out there. It never gives the first proof.
- **A failure stands** until a later commit has a full proof.
- **What fails while its holder works on it is `out_of_date`, not `contradicted`.** Nobody said that it was finished. After the release it counts.
- **The package file on the target branch counts first**, then the one of the present commit, so a branch cannot drop its own `needs`.
- **The beginning.** The heads of all branches in the first recovery record are the past, and nobody is asked about it. The branch of that first claim is not part of the past: its commits belong to the claimed package.
- **Work in progress is not a difference:** what the holder of a living claim changes, and what a package changed itself after its last proof, as long as nobody says that it is finished.
- **"Reported"** is read from a handoff (`state: finished`) and from a commit message in which the ID and a word such as "done" stand side by side. The words are in `schema/defaults.json`. Missing such a sentence does no harm: the package is then `open`, and also not finished.
- **"Could not look" is never "no difference".** A worktree or a record that cannot be read ends the command with exit 4. A damaged journal is a difference: it is read up to the damage, and Git, evidence and claims count.

## Answers
- **An answer is a journal entry and changes nothing else.** `wz` repairs, moves and deletes nothing. `repair` and `owner` say what will happen, and by whom. A difference that waits for the owner still stops the claim it concerns.
- **The key of a difference comes from what differs.** If that changes, the key changes, and the old answer no longer counts.
- **A branch that nobody claimed is one question, not one for each commit.** The answer covers the commits that it had then.
- **Commits on the target branch that nobody explains, files of an unknown author and changed package files belong to the owner.** A session cannot decide them.

## Checking finished packages again
- **When:** at a claim, for each package it needs whose files changed since the proof, if its work is in the present commit; and with `wz state --verify`. All of them share one clean copy, and each check runs once.
- **Each is held for that moment,** because only a holder may write evidence. This claim has the session `wz-<process>`, and the key of its journal entry begins with `repeat@`, so that it never looks like work on the package. If `wz` was ended by force, the next claim removes it.
- **A package that another session works on, that failed, or that was taken out is not repeated.** The claim is refused and says what comes first.

## Time
One project with 300 packages, 4,800 commits, 5,100 evidence files and 301 branches. Goal of the specification: under 5 seconds without repeated checks.

| Case | Linux container | Windows |
|---|---|---|
| `wz state`, all packages proven | 2.8 s at best; 4.4 to 13 s on battery | 7.1 to 8.0 s at best; up to 19 s |
| `wz claim` of a package that needs 299 others | 2.9 s at best; 7.5 to 14 s on battery | 10.4 s at best; up to 17 s |
| `wz state` after one commit changed a file of every package | 7.4 s | 22 s |
| `wz claim` after that commit: checks 299 packages again | not measured | 103 s |

**The goal is reached on Linux and missed on Windows.** All of it is one laptop, used by other programs at the same time. On battery its processor was so uneven that a fixed loop took between 1.2 and 9.7 seconds, so the best values say more about `wz` than the others. The two worst cases were measured once.

Where the time goes on Windows: opening about 5,700 small files takes at least 2.5 s, more threads do not help, and a program start takes about 0.17 s. In the last row it is the claim, the journal and the evidence of each of the 299 packages. What remains is a stored copy of records already read. It is left out: it could hide a record that was changed, and ordinary projects are far smaller.

## Limits
- **A caller without `WZ_SESSION` and `WZ_AGENT` counts as a person.** An agent that leaves them out could decide for the owner. The program that starts sessions must set them.
- A claim whose session is gone is named, but only a call with the name of that session can release it.
- A need must be proven. Work from before Wizzed cannot be a need until a claim and a final check prove it.
- If somebody deletes work together with its tests, a repeated check can pass (WP1.07).
- The present profile decides which checks prove a criterion. Evidence made with an older profile is not refused in the state; `ready` refuses it.
- **A process number that is used again** is recognised since 25 December 2026: a program that started after a record was written did not write it. This was no rare case: Windows gave 20 of 384 programs a number that another one had had in the 40 seconds before, and an open action was then not named. The formats did not change, because every record already has its time. What remains:
  - On Windows the question takes about a second. It is asked only if a program with the number runs, once for all of them.
  - Where the system has no `/proc` and is not Windows, only the number counts, as before. The same is true if the start of a program cannot be found out.
  - If the clock of the computer is set back while a program runs, that program can count as ended.
- With a Git older than the required 2.53, a changed submodule can be missed.
- One device. Several devices come in Phase 4.
