# 33. Failures, diagnosis and stops

28 December 2026, work package WP2.06 (R4-10, R4-11, R4-12, E2-02, E2-03, E2-04). The specification stays the source, sections 4 and 6. It builds on [0018](0018-watched-run.md), [0021](0021-checkpoints.md) and [0024](0024-build-and-debug.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/failure.js` | `answer(past, failure, run)` → `{ do, pause, why }`, `history`, `due`, `classOf(session)`, `LIMITS`, `PAUSES` | The only place that says what follows from a failure. It starts nothing |
| `core/diagnose.js` | `diagnose(at, …)` → `{ path, line, cause, command, evidence, approach, planFault }` | One diagnosis, or an error. Works in a copy that is thrown away |
| `core/stop.js` | `requested`, `ask`, `served`, `obeying`, `severe`, `restart`, `open` | Stop files and severe errors. No other part looks at the files |
| `core/watch.js` | `LIMITS.session`, `LIMITS.silent` | From `schema/defaults.json` |
| Error of `wz` | `failure: { class }` or `severe: true` | Any part can say so with an error that it throws; `core/run.js` answers it |
| Journal | `stop`, `severe`, `restart`, and `record` with the key `failure@<n>` | What was counted stands only here, so another run goes on counting |
| `adapters/<id>/adapter.json` | `permissionFloor` | Every adapter needs it |
| `adapters/<id>/index.js` | `result` → `outside`, `excess`; `follower().ran()` → `[{ text, output }]` | The output of a command is compared and never written down |

## Decisions
- **What was counted belongs to one version of the package file.** A new version, or a return by the owner, begins the count again. A new run does not. Otherwise "at most twice" would mean twice per start.
- **A diagnosis that is due comes first, whatever happened in between.** The note about a failure says what follows from it. If the run ends before the diagnosis is there, the next one makes it before any session builds. Otherwise a stop at the right moment would allow a third repair. This holds also if `wz` itself was ended by force: `core/last-run.js` reads the note about the failure, and only a session that builds counts as one that left work.
- **A diagnosis counts only with a command that the session ran and a line that this command printed.** `wz` compares both with the output of the session. So a theory that was only taken over is refused, with the reason, and a second session tries. After that the package stops. Whether the cause is true, `wz` cannot know: the build and the final check after it show that.
- **What earlier sessions thought reaches the diagnosis as "reported",** what `wz` saw as "verified". Findings of a review count as "reported": they are the word of a session.
- **More rights than given counts first.** However such a session ended, by a full context, a limit or the owner, it is a severe error and stops the project.
- **What a session says about the package counts also if it did not finish.** A line `Deviation:` or `Needs the owner:` in its commits ends the run before another session goes on. What it left is looked at in the same way if `wz` itself was ended by force after it.
- **A claim that is lost is recorded in the journal of the project,** not in that of the claim, because somebody else may hold the package by then.
- **Waits belong to one run.** A person who starts anew has seen why the last one ended. While the service is away, the usage cannot be read either; during a wait that is one more wait. At the start of a run it stops it, as section 4.2 says.
- **A review or a diagnosis that does not finish has a class, too.** The final check does not run again for it.
- **A used-up budget is no failure.** Whichever session it ends or keeps from starting, the run stops with `BUDGET_USED` ([0034](0034-budget.md)): nothing is counted, and no wait helps before the reset.
- **90 minutes stop the package, and count as F2.** Section 4.1 names "over time" as F2, section 4.2 as a stop. Both hold: the run ends, and the third time the limits are used up. Silence of 10 minutes is only F2.
- **Work that was not committed becomes a commit after a time limit,** but only files that belong to the package. The rest stays in the worktree and is named.
- **A request by `wz run --stop` means one run,** by the number of its process. It cannot hold up a later run. A file that a person made holds until a person removes it.
- **All ways to stop are one way inside:** a stop file acts like `Ctrl+C`. So whatever can be interrupted by one can be interrupted by all.
- **The target branch is looked at only after a failed check.** A check that also fails there stops the run, except when this package has to make it pass for the first time. A package that is merged already and needed the same check shows that it passed there once.
- **A new dependency needs its file by name under `touches`,** not only a pattern that happens to fit it. The owner approved the package with that name in it, and it counts only for the places that the entry fits. Which files count stands in `schema/defaults.json`: `classes.dependencies`, and `classes.manifests` for files like `package.json`, where only the fields that name parts and tools count.
- **A fact that is unknown is looked for twice:** in what the package names, and in what the session really changed, because a new file fits no list before.
- **A long run needs few jobs of Windows.** Repairs, reviews and waits open many controllers in one process; the helper is therefore used again ([0002](0002-target-branch-and-formats.md)).
- **The permission floor belongs to `wz`, not to the device.** So nobody has to write rules by hand, and what the person forbids counts as well. It is in the words of the agent and takes the place of no isolation, which comes with Phase 5.

## Limits
- A review and a diagnosis have a limit of 30 minutes and are not watched for silence.
- The outcome of a package counts F1 to F3 only.
- An invalid profile is recorded only if the name of the project in it can still be read.
- The stop file is looked at twice a second. Reading the usage cannot be interrupted; it takes 90 seconds at most.
