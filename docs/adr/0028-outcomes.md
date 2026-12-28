# 28. What became of a package, reasons for a return, and the agent's own memory

27 December 2026, work package WP2.14 (R12-01, R12-02, R12-03). The specification, sections 3.11 and 4.1, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/outcome.js` | `settle(at)` works out one outcome for each decided package and stores what is new. `read(project)` gives the last outcome of each package, `textOf` the text for a person | The only place that writes `records/outcomes/`. Lessons (WP2.15) and the packet of a session read from here and count nothing again |
| `core/fingerprint.js` | `of(name, text)` | The only fingerprint of a failure. The repair loop (`core/failure.js`) uses the same one, or "the same failure twice" and the outcome would disagree |
| `core/observed.js` | `changes(at, given, arrived, own)` | Which accepted package a later commit of the target branch changes. It only reads |
| `core/decide.js` | `REASONS`, `chosen`, `reasonOf` | The list of reasons stands here once |
| `had` of `core/session.js` | `{ skills, packs, lessons }`, each entry with `name`, and `version` or `sha256` | **Whoever puts a skill, a pack or a lesson into the task of a session names it here.** `core/review.js` does it for its skill. `core/run.js` gives empty lists until the skills `build` and `debug` come (WP2.04): then `had.skills` holds `{ name, sha256 }` of the text that was handed over |
| Capability `memoryOff` of an adapter | `supported` only if the program can switch reading and writing off | A new adapter without it is reported and may not review |

## Decisions where the specification is silent
### The outcome
- **Nothing is counted while the work runs.** Everything is worked out afterwards from the journal, the evidence, the reviews and the decisions. So whoever deletes the file gets the same content again, and a count cannot drift from what happened.
- **One line holds the whole story of a package, up to its last decision.** What follows that decision does not belong to it. A new decision, or a change of the owner, adds a line; the last line with an ID counts.
- **It is worked out right after each decision,** and by `wz review --outcomes`. If that fails, the decision stands and a warning says what to do.
- **An attempt is a session that builds.** A planned change of session and a limit of the plan are none (section 4.1), and neither is a session that should have gone on in an old one and never began ([0043](0043-go-on-and-message.md)). A repair is an attempt after a failed final check or a failed review. A new session after the owner returned the package is an attempt and no repair: nothing had failed.
- **Work that no `wz run` did has no number of attempts.** Nobody knows how many sessions it took, so the number is `unavailable`, and so are its tokens. Its agent and model come from the evidence.
- **A sum with one unknown part is unknown.** A part would look like the whole. The same holds for a package whose journal is damaged.
- **The failure classes F1 to F3 are derived here.** F1 is a limit of the plan, F2 a session that failed or was cut off, F3 a failed check or a critical or major finding. A stop by the person is no failure. F4 to F7 stand as entries of the journal, see [0033](0033-failures-and-stops.md); the outcome does not count them yet.

### The fingerprint
- **It is stored with the evidence,** in the new optional field `fingerprint`. The log goes after 30 days; without the field the same outcome could not be built again later.
- **The name of the check and the first three lines that speak of an error,** without numbers, paths and colours. Lines such as "0 errors" do not count. If no line speaks of an error, the last three lines are taken.
- **Evidence from before this version has no fingerprint.** The outcome says `unavailable`.

### The reason for a return
- **The owner names one of the seven reasons first, then own words if wanted:** `--reason incomplete`, or `--reason "incomplete: the empty list is missing"`. Free text alone is refused, because nobody may guess the reason later.
- **The reason stands in `details.reason` of the record,** and the text of the owner stays as it was written. The format of a decision has not changed.
- **A decision from before this version keeps its words and has the reason `unavailable`.**

### Changes to accepted work
- **`observed` says what the owner did, never why.** Stored are the commit, the files and the number of lines. The message of the commit is left out: it could be read as a reason.
- **A commit counts if it changes or removes lines that an accepted package brought,** or adds some in the middle of them. `git blame` tells who wrote a line. Another place of the same file does not count, and neither does a new file. A file without lines, such as a picture, counts as a whole.
- **Only files that hold work of a package are looked at.** Each of them costs one start of Git, and a project can have many commits that nobody accepted.
- **A commit that the owner added to a package by hand** (`wz state --answer <key> adopt`) stays a change after the yes for that package. For every other package it is work and no change.
- **A squash or a merge counts if it holds something else than was accepted.** Then the difference is only that part.
- **The work of another package is never the owner's change.** Until Phase 7 only the owner merges, so everything else on the target branch is.
- **No answer creates nothing.** `wz review --outcomes` shows what waits, and stores nothing about it, however long it waits.

### The agent's own memory
- **Two switches, a setting and a variable.** The adapter for Claude Code gives both since WP2.01. Each of them alone is enough in the tests, so one that a new version forgets does no harm.
- **An agent that cannot do it is reported at two places:** by `wz doctor`, and as a warning of each session. It may still build, but not review: what it remembers would steer a judgement, and nobody would see it.

## Measured with the real program
Claude Code 2.1.356 on Windows, 27 December 2026, with a small model. Each of two sessions got a memory folder of its own with a marker word in it, and the same task: name the word if you know it, then remember something new.

| Memory | Answer | The folder afterwards | Time |
|---|---|---|---|
| on, as a control | the marker word | one file more, and the index changed | 25 s |
| off, with both switches of `wz` | `NONE`; the word stood nowhere in the output | unchanged | 16 s |

## Limits
- **One outcome per package counts sessions, not the owner's time.** What the owner corrected in the worktree before the commit is not seen.
- **A changed line is found by who wrote it last.** If a second change of the owner touches the same line again, that second one does not count for the package.
- **Many commits that nobody accepted make it slow.** Each commit that touches files of a package costs one start of Git, and one more for each such file. Tried on a history with 166 such commits, on a busy computer: after 50 seconds and 124 starts it was not finished, and nearly all of that time was starting Git. A project whose changes are accepted has few of them.
- **A rebase with several commits is not recognised as accepted work** ([decision 22](0022-approval.md)), so changes to it are not either.
- **Outcomes lie on this device,** beside the evidence. Sessions on another device are missing there until Phase 4.
- **No session is given a pack or a lesson yet,** so these lists are always empty.
- **An agent could keep something elsewhere than in its memory.** The trial proves the memory of the program, not every file that a session may write.
