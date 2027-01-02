# 60. Checks, installations and engines behind the wall

2 January 2027, work package WP5.25 (R4-89). The specification stays the source. For people: [use](../use.md#isolate-the-sessions). The isolation itself and its proof: [0058](0058-isolation.md).

**What comes from the project, or reads it, runs in the isolation. The gate, its records and the bans stay outside, so nothing in there can reach them.**

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/walled.js` | `control(at, { except })` → a controller like that of `core/process-tree.js` | The one way for every caller that starts a program of the project. `at` holds `root`, `profile`, `target` and `unattended`. Who opens it closes it, and passes its `warnings` on |
| | `decide(profile, { unattended, except })` | Says whether the isolation is used, and why not |
| | `walled({ adapter, root, found, purpose })` | The place itself: `run`, `engines`, `enter`, `bring`, `restore`, `take` |
| | `installed({ … })` | Runs `prepare` in a place of its own and puts the result into the other place |
| `engines` of the controller | `command`, `forScript` | The same answers as `core/engines.js`, for the system inside. Who starts an engine asks `control.engines ?? engines` |

## Decisions where the specification is silent
- **Unattended: the isolation, or exit code 3.** There is no third way. Whoever starts unattended work sets `unattended` in `at`, and it reaches every caller.
- **Watched: the usual way once it was proven on this device and the profile names a workplace file.** Without that file nobody knows whether the tools of the project are inside. Then the work runs as before, with the warning `ISOLATION_NOT_USED`. A device where the isolation was never tried gets no warning; `wz doctor` says it.
- **The fast checks of `wz check` stay in the worktree while a person watches,** and `wz` says so. To open and prove a place takes 20 to 30 seconds, longer than most of them. The final check uses the isolation. The same holds for a single question of `wz check --impact`, whose data are kept on the device.
- **The CI counts as a place that is thrown away.** It opens no isolation in itself.
- **An installation has a place of its own.** It reaches the addresses for installations; the place of the checks does not. What it made goes from place to place and never onto the device.
- **Files come out as data, and only those that somebody asked for:** pictures of a check, the answer of an engine. Links and names that lead out of the folder count for nothing.
- **Engine files for the system inside** are fetched like those of the device and compared with the checksums of the release. No new source.
- **A place that breaks down is no failed check.** It stops the run, because it says nothing about the change. An installation that fails makes its checks "not run".
- **One controller at a time in one `wz`.** On Windows a controller that stops its programs ends everything that this `wz` has started at that moment, also the calls into another place. So the look at refused addresses ends its question and rests before programs are stopped.
- **Questions of the gate stay outside:** the rules of packs, and the question for the version of a tool. Their words come from the target branch or from the release, never from the change.
- **Hidden tests that ask a started product need a person who watches,** because the product runs on the device.
- **A session that goes on in an older conversation, or that uses the started product, stays outside** in watched work, with the warning.

## How it was tried
- `test/T4-89.test.js`, with a stand-in for the isolation.
- Twice in Docker Sandboxes with an invented repository: a script of the project and the engine for secrets ran inside, a marker in the home folder was not reachable, an address that nobody named was refused, and a program that had detached itself was gone after the time limit.
- Once more there, one after the other: a hidden test, and a tool that names the users of a file, whose data came back.
