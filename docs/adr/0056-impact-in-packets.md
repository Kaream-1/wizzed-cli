# 56. Who uses a file: for the reviewer, not in the packet of the builder

1 January 2027, work package WP2.11 (R2-39, R2-42). The engine itself: [record 13](0013-impact.md).

**The review names protected files that use a changed one (R2-39).** The builder was to get a list of all users too (R2-42). It was built, compared and taken out again before any release: see "Does the list help the building session?".

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/impact.js` | `impactAt(at, choose, { clean, signal })` → `{ result, reason, message, engine, files, users, unknown, notAsked, notSeen }` | For the work of `wz` itself. It asks about a commit and never throws because there is no answer. `impactOf` stays for the command |
| A wrapper in `adapters/impact/`, or a tool of the project | `way` for each user: the files between, from the changed one on. Optional | Without it the way is shown as not known |
| `core/class.js` | `protectedOf(profile, paths)` | Which files are protected because of where they lie |
| `core/review-packet.js` | `wayOf(user)` | One wording for the packet of the reviewer, the review and the page |
| Review record | `protectedUsers`, optional: a list, or `{ result: "not_run", reason }` | A record from before this package has none, and the page says `not_run` |

## Decisions where the specification is silent
- **The commit is asked about, not the folder.** If the folder stands clean at the commit, it is asked. Otherwise a clean copy is, whose data is kept for the next time. A tool of the project that needs installed parts may not work in such a copy; then the review says `not_run`.
- **At most 30 files are asked about,** because each is one start of the engine. The review names the others.
- **"Protected" means a rule about paths** or a fact that names its paths. A fact about the whole project would make each user protected and the list worthless.
- **A deleted file is not asked about.** A use that is left breaks in the checks.
- **The reviewer's answer does not decide** about `protectedUsers`; `wz` writes it into the record.

## First use, on Wizzed itself
Windows, about 1,500 files, data of an earlier commit not there: 93 seconds for one file. The next commit with two files: 54 seconds. This comes once for each review.

## Does the list help the building session?
Prepared on 1 January 2027, before any session, in `test/skills/impact/`.

- **Six packages in one project of 112 files, two sides, three rounds: 36 sessions.** Both sides have the skill `build` and the same packet, made by the packet and the engine of `wz` itself. Only the list of users differs. The project is JavaScript without a type check, so nothing names a forgotten place.
- **In four packages the meaning of a value changes,** and it goes on through a second file under another name: a unit, a last day, an order, a value that can be missing. In one only a string leads to the file, which the list cannot show. One is small, and the list can help with nothing.
- **Each place has an answer of its own,** 46 in all. What a command has to say comes from the untouched project, with other data than a session sees. Good solutions meet all answers, and planted faults miss exactly theirs.
- **The rule for the result** stands in `report.js`: no answer is worse, and at least 3 and a fifth fewer places are missed, or not more are missed and the usage is at least a tenth less.

    node Tools/try-skill.js impact --agent adapters/skill-trials/claude.js --model <model> --own skills/build --keep <folder for the sessions> --go
    node test/skills/impact/report.js <record>

### Result
**No gain shown. The list is out of the context packet, and the engine stays for the reviewer.** The owner decided this on 1 January 2027, after two of three rounds: "Stop, take it out". The record is `test/skills/impact/trials/2027-01-01.json`.

| After two rounds | Without the list | With the list |
|---|---|---|
| Sessions | 12 | 12 |
| Places missed | 0 | 0 |
| Usage, mean of the two rounds, all packages | 641,450 | 707,294 (10 % more) |

- **It was stopped early, so `report.js` still says "no result yet".** Less usage could not come out any more: the middle of three sessions lies between the two that are there, and even the best case for the list was 1 % more usage, where the rule asks for a tenth less. Only missed places could still decide for the list: the side without it would have had to miss at least three in its last six sessions, after none in twelve.
- **What this does not show:** neither side missed anything, so the packages were too easy to show whether the list prevents a miss. Nothing is known about larger projects or weaker models.
- All 24 sessions started the skill `build`. The record says `started: false` for the side without the list, because the frame never marks the text "without"; the logs of the sessions show it.
- The run stopped once after seven sessions, for an unknown reason, and was continued with the same command. A session that was probably cut off then is not in the record.

The prompts of the comparison stay as they were used, in `prompts.json`. `make.js --prompts` cannot write them again, because it needs the packet with the list. Who wants to try again, for example with a larger project, builds the list anew: the decisions that helped were to ask first about files that the package names exactly, to put documents after code at the same distance, and to begin with a line that says how far the list reaches.
