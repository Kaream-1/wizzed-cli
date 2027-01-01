# 56. Who uses a file, in the packets of builder and reviewer

1 January 2027, work package WP2.11 (R2-39, R2-42). The engine itself: [record 13](0013-impact.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/impact.js` | `impactAt(at, choose, { places, clean, signal })` → `{ result, reason, message, engine, files, users, unknown, notAsked, notSeen }` | For the work of `wz` itself. It asks about a commit and never throws because there is no answer. `impactOf` stays for the command |
| A wrapper in `adapters/impact/`, or a tool of the project | `way` for each user: the files between, from the changed one on. Optional | Without it the way is shown as not known |
| `core/class.js` | `protectedOf(profile, paths)` | Which files are protected because of where they lie |
| `core/packet.js` | `build(…, { impact })` | The section "Files and tests that use these paths" |
| `core/review-packet.js` | `wayOf(user)` | One wording for packet, review and page |
| Review record | `protectedUsers`, optional: a list, or `{ result: "not_run", reason }` | A record from before this package has none, and the page says `not_run` |

## Decisions where the specification is silent
- **The commit is asked about, not the folder.** If a worktree stands clean at the commit, it is asked. Otherwise a clean copy is, whose data is kept for the next time. A tool of the project that needs installed parts may not work in such a copy; then the packet says `not_run`.
- **At most 30 files are asked about,** because each is one start of the engine. The packet and the review name the others.
- **At most 50 users stand in the packet,** so that the list does not push out what comes after it. A file that uses several changed ones stands there once, with the nearest. At the same distance, documents come after code. Old copies of the plan (`productPlan.old`) are left out.
- **Files that the package names exactly come first,** in the question and in the list. Those that only fit a pattern such as `src/**` follow. Without this rule the first 30 by alphabet were asked about, and the file that the package is about could be missing. The preparation of the comparison showed it.
- **The first line says how far the list reaches.** If it has no room, the users are left out too: a list alone would look complete.
- **A user is `reported`, not `verified`.** The answer of the engine is no proof.
- **Without an engine the context packet says nothing** about it. The review and the page say `not_run`, because R2-39 asks for that.
- **A package without `touches` may change everything,** so nobody is asked.
- **The early warning does not ask.** It runs before an edit, and an answer can take more than a minute.
- **"Protected" means a rule about paths** or a fact that names its paths. A fact about the whole project would make each user protected and the list worthless.
- **A deleted file is not asked about.** A use that is left breaks in the checks.
- **The reviewer's answer does not decide** about `protectedUsers`; `wz` writes it into the record.

## First use, on Wizzed itself
Windows, about 1,500 files, data of an earlier commit not there: 93 seconds for one file. The next commit with two files: 54 seconds. In `wz run` this comes once for each commit that gets a packet, in `wz review` once for each review.

## Does the list help the building session?
Prepared on 1 January 2027, before any session, in `test/skills/impact/`.

- **Six packages in one project of 112 files, two sides, three rounds: 36 sessions.** Both sides have the skill `build` and the same packet, made by the packet and the engine of `wz` itself. Only the list of users differs. The project is JavaScript without a type check, so nothing names a forgotten place.
- **In four packages the meaning of a value changes,** and it goes on through a second file under another name: a unit, a last day, an order, a value that can be missing. In one only a string leads to the file, which the list cannot show. One is small, and the list can help with nothing.
- **Each place has an answer of its own,** 46 in all. What a command has to say comes from the untouched project, with other data than a session sees. Good solutions meet all answers, and planted faults miss exactly theirs.
- **The rule for the result** stands in `report.js`: no answer is worse, and at least 3 and a fifth fewer places are missed, or not more are missed and the usage is at least a tenth less.

    node Tools/try-skill.js impact --agent adapters/skill-trials/claude.js --model <model> --own skills/build --keep <folder for the sessions> --go
    node test/skills/impact/report.js <record>

### Result
Not decided yet: the comparison is not finished. If the list does not help, the list leaves the context packet, and the owner decides whether the engine stays for the reviewer.
