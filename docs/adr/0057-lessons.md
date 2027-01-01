# 57. Lessons, the proof of a new check, known failures

1 January 2027, work package WP2.15 (R12-04 to R12-07). The outcomes that all of this reads: `core/outcome.js`.

**Code decides when something is learned, a session proves the cause, and only a proven form that the owner accepted counts.** No session receives the text of a lesson.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/lessons.js` | `triggerOf(outcome, earlier)` → `{ trigger, failure, states }` or `null` | Pure. `earlier` are the outcomes decided before it |
| | `settle(project, outcomes)` → `{ added, due }` | Writes the candidates whose cause a run proved already. Starts nothing. `due` needs a session |
| | `look(at, due, { signal, run })` → `{ added, warnings }` | One diagnose session for each package that is due |
| | `lines`, `read`, `add` | The only way into `records/lessons/<project>.jsonl`. A change of status is a new line |
| `core/lesson-proof.js` | `prove(at, id, ref, { signal, run })`, `activate(at)` | `candidate` → `trial` → `active`. Both are the only ones that change a status |
| `core/known-failures.js` | `entries(at, name, past)` | Entries for the context packet of a repair or a diagnosis |
| `core/learning.js` | `work(outcomes, lines)`, `look(project)` | The numbers for the doctor. Only reads |
| `core/diagnose.js` | `lesson: true`, and `lesson` in the answer | In a run the lesson is optional; a session that is there for it has to give one |
| Outcome | `at`, `repaired`, `cause` of an `F3` failure, all optional | A line from before this package has none. `wz review --outcomes` adds them |

## Decisions where the specification is silent
- **At most one trigger counts for a package,** the first of: `returned`, `escaped`, `same-failure`, `solved-late`, `went-better`. What the owner said weighs more than what the code counted.
- **One failure and its repair is "as planned".** `solved-late` needs two repairs, or a diagnosis that proved a cause.
- **`went-better`** means right at the first attempt, where the middle of at least five earlier accepted packages of the same class is two attempts or more.
- **No session starts by itself after a decision,** because the owner sits at the terminal. The answer names `wz review --lessons`, which asks the sessions.
- **The check is tried with only the tests and the new files of the branch on top.** With the whole branch, its repair would reach the faulty state too, and the check could not fail there.
- **A check is asked only about accepted commits whose files fit its `when`.** Those that hold the fault itself are left out. If fewer than 20 exist, all of them count, and the answer says how many.
- **A program that did not end by itself proves nothing,** neither on the faulty state nor anywhere else: `LESSON_UNPROVABLE`, not a failure.
- **`active` needs three things:** the owner accepted a change with that file after the proof, it arrived, and the entry of the check or the file is the same as it was proven.
- **A failure returned** if it has the fingerprint and the check of a lesson, or if the lesson's own check fails, while the lesson is active. It is a warning also under 20 cases; only the numbers wait for 20.
- **A known failure is a hypothesis with its source,** never an instruction. A damaged file of outcomes does not stop a run; the doctor names it.

## Limits
- Packages of an objective get no outcome, because the owner decides only about the milestone. So they leave no lesson and no known failure.
- Of `rule`, `document`, `skill` and `pack` the code proves only that the branch changes the file, not that the lesson stands in it.
- A new file of the branch goes on top of the faulty state even if it holds product code.
- All trials used a stand-in for the agent. How good the lessons of a real model are is not known.
