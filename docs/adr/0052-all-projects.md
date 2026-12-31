# 52. One look over all projects

29 December 2026, work package WP4.15 (R4-65). The specification stays the source, section 6. It builds on [0007](0007-state-and-recovery.md), [0034](0034-budget.md), [0037](0037-scheduler.md) and [0043](0043-go-on-and-message.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/overview.js` | `look({ env })` → device, limits, projects with `inWork`, `waiting`, `warnings`, `run`, `sessions` | Only reads. The view of Phase 7 (R10-13) grows from it |
| `core/overview.js` | `age(at, now)` | The words for the age of a fact |
| `core/budget.js` | `last(agent)` | The last reading of each window in the ledger |
| `core/guard.js` | `lastReading(agent)` | The last reading of the usage guard, or null |

## Decisions
- **The list of projects is `projects` in the device settings.** No second list. A project with a claim or a run that is missing there is named, so nothing works unseen.
- **The state comes from `see()` of the scheduler,** as in `wz next`. So both always say the same.
- **No agent is asked,** because the requirement says that the command reads the files that exist. `wz doctor --agents` asks. Of the two stored readings the newer one counts for each window, and one from before a reset is `unknown`.
- **Each fact has a time, or `null`.** A claim, a card, an offer and a journal entry have their own. For a commit it is the time of the commit. Where no source holds a time, the text says "age unknown".
- **Whether the holder works** is `true`, `false` or `unknown`. A claim without the number of a process, as a session that a person started makes it, is `unknown`. `lastSign`, the newest entry in its journal, helps to judge.
- **One project cannot spoil the others.** Every error in a project is caught there, also a fault of `wz`. The exit code is then 1.
- **A path that is not whole is refused,** because it would mean another folder in each terminal.
- **Three projects at the same time.** Each starts Git several times.

## Limits
- **A project on a drive that does not answer** holds up the whole answer.
- **A session in the list is no proof that it works.** The list says when it was last written.
- **What happened on other devices** is seen only as far as Git brought it here.
