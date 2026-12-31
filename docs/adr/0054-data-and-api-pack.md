# 54. The data pack, the API pack, and rules that ask

31 December 2026, work package WP6.15 (R6-28, R6-29).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `riskRules[].asks` and `riskRules[].engines` in `pack.json` | A rule that looks at the change itself | It can only raise a class, like every rule of a pack. 0 is no, 1 is yes with the reason in the first line, and every other end counts as yes |
| `packs.asked(profile, paths, { root, base, commit })` in `core/packs.js` | The profile with these answers, for `classify` | Whoever classifies a change that exists calls it first. A plan has no change yet, so there the rule is left out |
| `WZ_BASE` for each check, `WZ_COMMIT` for a rule | The commit where the branch left the target, and the commit in question | Without `WZ_COMMIT` the files in the folder count |
| `packs/common/before.js` | `before(folder)`: changed files, a file as it was and as it is, a copy of the version before | Packs that compare two versions use it |
| `packs/common/product.js`, `settings.js`, `engine.js` | Start the product, read the file of a pack, start an engine | Shared by all packs that ship with Wizzed |
| `test/changed-project.js` | The sample application as a project with a change on top | |

## Decisions where the specification is silent
- **How a comparison raises the class.** An optional field of the rule was enough. An answer that broke down counts as yes, because a comparison that failed must not make a change look harmless.
- **Compared with the commit where the branch began,** not with the tip of the target. Otherwise what others added since then would look like something that was taken away.
- **Each pack has a file of its own in the component,** `data.json` and `api.json`, like `interface.json`.
- **The version before builds and fills the copy** with its own commands, if it had a `data.json`. So the rehearsal begins where a real database would stand.
- **Lost** means fewer rows, a table or column that is gone, or fewer filled values.
- **Only a lock on the whole table counts** in PostgreSQL. A table that grows takes others with the same name for a moment, again and again, and a large `UPDATE` looked like a long lock until they were left out.
- **SQLite:** the journal file beside the database shows how long somebody writes. In other journal modes the running time of the command is the upper limit. A second writer that asks would disturb the change itself.
- **The database starts with a few lines of our own.** Testcontainers is a library and no program, and would bring a dependency. Each container carries a label with its program; one whose program is gone is removed at the next start.
- **Users of an interface come from both versions** of `api.json`. Whoever leaves the list in the same change is still named.
- **A warning of the engine for the comparison counts as a break,** for example an optional field that is gone: somebody can rely on it.
- **An exception lets the check pass and leaves the class.** The owner still decides about a break.
- **Six remarks of oasdiff count as warnings here** (`packs/api/levels.js`), such as an optional field of an answer that is gone. By itself it leaves them out.
- **A project cannot keep the engines quiet.** Both read settings from the folder where they run, Schemathesis even program code. So each runs in a new folder of its own, with empty settings of ours.
- **No request leaves this computer.** The address is that of the started service; those in the description do not count, only their path. No redirect is followed.
- **What was not compared is no pass.** A comparison that stopped early, an operation that was not asked, and a service that accepts nothing end the check with an error. If only some operations accepted nothing, a note names them.
- **The service is asked with fixed chance** (50 cases for each operation, always the same start), so that a repaired fault is seen to be gone.

## The engines, on the planted cases
| Engine | Result |
|---|---|
| oasdiff 1.46.0 (Apache-2.0) | Six of six breaks, additions left alone; 2 seconds |
| Schemathesis 4.36.5 (MIT) with Python 3.13.18 and 28 more packages | Six of six differences, the sound operation left alone; 13 seconds |
| Squawk 2.77.0 (Apache-2.0) | **Left out.** On the five PostgreSQL cases of the data pack it misses lost rows, a lock that is held and the way back, and gives four warnings on the sound change. The rehearsal finds all four |

Both were tried on Windows 11 and in a Linux container (Debian 12) without network, with the same result.

Two packages of Schemathesis (`anyio`, `graphql-core`) are not the newest: those were two days old, and the waiting time of three days counts for parts too. `certifi` and `hypothesis` are under MPL-2.0 and unmodified.

## Limits
- The rehearsal works with invented data and on this computer. It says nothing about the load of the real product.
- A PostgreSQL lock shorter than about 20 milliseconds is not seen. In SQLite each lock is on the whole database.
- A SQLite lock shorter than the time between two looks at its journal is not seen. The aim is 4 milliseconds, and a busy computer needs longer. If no lock was seen, the output names the longest time between two looks (`none longer than 0.02 s`), and a note says if it is longer than the lock that is allowed.
- Times are those of the computer that rehearses. A slow one measures longer locks, and `longestLockSeconds` is compared with these.
- Other databases than SQLite and PostgreSQL are named as not rehearsed.
- `node:sqlite` still calls itself experimental.
- The service is asked without a sign-in. One that needs it must offer a start for tests.
- The comparison with the service needs data that fit: an operation with `{id}` is only compared well if the service knows one of the numbers that are tried, or if the description gives an example.
- A description in several files is refused with a hint to name the bundled one. Until then its class counts as protected.
- Only descriptions in the form of OpenAPI 3 are compared.
