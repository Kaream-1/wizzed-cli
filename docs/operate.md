# Running and repairing Wizzed

`wz` has no service. It runs only while a command runs.

## Where things lie
Everything of Wizzed on a device is in `.wizzed` in the user profile. The project itself holds `wizzed.json`, the folder `.wizzed/` with `packages/`, `objectives/`, `goals.json` and `intake.json`, and `contracts/` for interface contracts. All of this is in Git.

| Folder | Holds | If it is lost |
|---|---|---|
| `app/` | The present release and the one before, each with its runtime | Install again |
| `bin/` | The start file `wz` | Install again |
| `engines/` | Outside programs, and their files as fetched | Install again |
| `records/` | Evidence, that of a CI in `ci/`, reviews, recovery records, handoffs, in `decisions/` what the owner decided, in `bans/` their yes to the bans, and in `outcomes/` what became of each package | **Cannot be made again,** except `outcomes/`: `wz review --outcomes` works it out from the others and the journal. The final check must run again for each open commit, and the owner must approve each open contract again. `wz state` then no longer knows which commits were accepted |
| `state/` | Claims and journal; in `pending-claims/` claims without a clear answer, in `sights/` since when a claim of another holder is unchanged; in `weaknesses/` the fetched data on known weaknesses; in `parts/` what registries said about parts, for a day; in `impact/` what the impact engine knows about each worktree; in `sessions/` the task and the output of each session of an agent, with complete command lines, for 30 days; in `conversations/` what a session that was cut off had said, for the next one, just as long; in `runs/` which run works now | Claims are gone, the history of actions too. Git and evidence still give most of the state. The data is fetched or built again |
| `logs/` | Output of checks, for 30 days | Nothing to do |
| `worktrees/` | Clean copies while a check runs. In `runs/` the worktrees of packages that agents build | In `runs/`: files that are not committed are lost. Commits are in the repository of the project |
| `coordination/` | What Git sends to and fetches from the coordination repository | It is made again |
| `config.json` | Settings of this device | Write it again |
| `bans.json` | What no agent may do on this device | No session starts. `wz profile --bans` in a terminal puts back what you accepted; without `records/bans/` it proposes a first file again |

The repository of a project also holds checkpoints: work of sessions that was not committed, under `refs/wizzed/checkpoint/`. `git for-each-ref refs/wizzed/` lists them. They were not scanned for secrets, and `wz` never pushes them. **`git push --mirror` would.** 14 days after you decided about a package, or merged it, the next `wz run` in the project removes them. If the commits were squashed and there is no decision record, they stay: `git update-ref -d <name>` removes one.

So back up `records/`, `state/`, `worktrees/runs/`, `config.json` and `bans.json`. There is no command for that yet.

## Install, repair, go back
The installer writes to two places outside `.wizzed`. One is the entry of the [usage guard](#the-usage-guard) in the settings that an agent has for all projects. The other is the start skill, one file `wizzed/SKILL.md` in the folder where an agent on this device looks for skills of all projects. A mark in the file says that it is ours. A skill of the same name that is not ours, or that was changed, stays as it is, and the installer says so.

| Goal | Do |
|---|---|
| Install or update | Start the installer of the new release: `install\install.cmd` or `sh install/install.sh` |
| Repair | Start the same installer again. It fetches only what is missing or damaged |
| Install without network | `wz-install --from <folder>`, with the files that another device keeps in `.wizzed/engines/files` |
| Take an update back | `wz-install --back`. Once more goes forward again |
| Remove Wizzed | `wz-install --remove` takes the start skill and the usage guard out. Then delete the folder `.wizzed` in the user profile. Evidence is lost with it |

## The usage guard
It works in sessions that a person starts. Sessions of `wz` have their own [budget](use.md#build-a-package-while-you-watch).

- **What it writes.** One entry in the settings of the agent, for the first agent `.claude/settings.json` in the user profile. `wz guard claude --settings` prints it. Every other setting stays as it was. A file that cannot be read is not changed, and the installer says so.
- **What it does.** While a session works, a small program beside it reads the usage: every 30 minutes, and more often near a limit. All sessions share one reading. At the limit the session is told to save its work and to end its turn. After the reset it is told to go on.
- **When the context is full.** Every step of a session sends its whole conversation again, so a long one costs more and more. The guard reads the size from the record that the agent keeps, and asks no model for it. At 160,000 tokens the session is told once to write down where it stands, and works on. At 275,000 it is told to write a handoff, to start a new session that goes on from it, and to stop; if it works on all the same, again after every further 25,000. No approval is asked for this. Where a session cannot start another one, for example in a terminal, it gives you one line to paste. What you have not allowed stays not allowed. A session at rest is never woken for this, and no message of yours is ever held back.
- **When the time of the reset is missing or wrong,** the length of the window counts, and every 30 minutes the guard looks whether there is room again. So another account is noticed too. If the usage cannot be read, the session goes on 30 minutes after the reset.
- **When it cannot help.** The session was closed, the computer is off, or a program started the session for one answer only. If you open a session again that was waiting, it goes on waiting.
- **Another usage guard** in the settings of the agent or of the project: ours is silent and the installer does not place it. `wz doctor` says so.
- **To stop a session for good,** tell it so before the reset, or close it. To switch the guard off for all, use `wz-install --remove`; the next installation places it again.
- **What it stores.** Times, percentages, the size of the context and the names of sessions, in `.wizzed/state/guard/`. No account and no text of a session. Entries go after 14 days.

## A release for the CI of a project
1. In a clean checkout of Wizzed, with the runtime of `wz`: `node Tools/make-release.js <folder>`. It writes `wizzed-<version>.tar.gz` and `wizzed.sha256`.
2. In the project: `gh release create wizzed-<version> <folder>/wizzed-<version>.tar.gz`. The name of the release is that of the file.
3. Put `wizzed.sha256` into `.wizzed/tool/` of the project and commit it. For a new version, do the three steps again.

The start script compares the checksum before it unpacks anything. Runtime and engines come from their makers, and the private cache of the CI keeps them.

## Reviews and pictures
Reviews lie in `records/reviews/<project>/<package>/` in the home folder of `wz`, beside the evidence. They are only added, never changed. Pictures and recordings that a check takes lie in `logs/<project>/pictures/` for 30 days; a record holds only their checksum. Use test data only: a picture shows whatever the product shows.

A review uses the plan of the agent, like every session. It takes one session; with a [security pass](use.md#security-pass) two, and three if there is something to refute. An answer that cannot be used costs one more session each time, so six is the most. A commit is reviewed once. To let protected changes go to an agent of another maker, set `"secondVendor": true` for the project in the settings of this device.

On Linux the browser needs things of the system that `wz` does not bring. On Debian 12 these packages were enough: `libnss3 libatk1.0-0 libatk-bridge2.0-0 libgbm1 libasound2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 fonts-liberation`. Without a font every page crashes. The browser also uses its own sandbox, which the usual settings of Docker do not allow, nor those of Ubuntu 24.04 (`kernel.apparmor_restrict_unprivileged_userns`). If one of these is missing, the browser does not start, and the check fails. The tool for desktop programs works on Windows only, and the window of the program is on the screen while the check runs.

## When something is wrong
Start with `wz doctor`. It changes nothing.

| What you see | Do |
|---|---|
| `ENGINE_MISSING`, `ENGINE_DAMAGED` | Start the installer again |
| `ENGINE_WEAKNESS` | Do not use this engine until a new release of Wizzed |
| `WAITING_OFF`, `SCRIPTS_OFF` | Run the command under `probe` in `.wizzed/intake.json` by hand, and switch the setting on |
| `wz.intake` did not run, `network_absent` | A registry gave no answer. Run the final check again later |
| `HELD`, and the session is gone | With a coordination repository: `wz claim <package> --takeover`, and again after 30 minutes. Without one: only a call with the same `WZ_SESSION` can release the package: set it, then `wz claim <package> --release` |
| `CLAIM_UNKNOWN`, `CLAIM_PENDING` | With a network connection: `wz claim <package> --resolve` |
| `CLAIM_LOST` | Another device took the package over. Your branch and worktree are still there: look at them before you claim again |
| `IMPACT_NOT_RUN` | The message says why; the hint names the output. If the data itself is broken, delete `state/impact/`. The next question builds it again |
| `LOCKED` | Another `wz` works on the project. Wait. If its process no longer exists, the next `wz` removes the lock itself |
| `SOURCE_UNREADABLE` | The message names the file or worktree. Make it readable, then try again |
| `CI_FAILED`, but everything passes here | Look for what the CI does not have: a file that is not committed, a program, another system |
| `RELEASE_REFUSED` in the CI | Release and `wizzed.sha256` do not belong together. Put both there again from the same folder |
| `KNOWN_FINDINGS_INVALID` | Repair `.wizzed/known-findings.json` on the target branch; the message names each fault. Until then every finding in it blocks |
| A finding blocks although it is in the list | The message says why: its end date is over, it is more severe now, or the target branch does not have it like this |
| `DAMAGED_RECORD` | Somebody changed evidence by hand. Restore the file from a backup, or run the final check again at a new commit |
| `BUDGET_USED` | Wait for the time that is named, or change `budget` in the device settings. The limits of 90 % and 95 % are fixed |
| `NOT_IN_FOCUS` | Name the project in a terminal: `wz profile --budget --focus <project>`. Or start its session yourself |
| `BUDGET_UNREADABLE` | Move the named file out of `state/budget/`. `wz` then counts its share of this week from zero, so lower the share for this week if it was nearly used |
| `USAGE_UNREADABLE` | `wz doctor --agents` says whether the agent is signed in, and why its limits cannot be read. After an update of the agent: `wz doctor` says whether its version was tested |
| `SESSION_NOT_READY` | Repair the settings file of the agent. `wz` does not start without it, because it could hold something that you forbid |
| `BANS_MISSING`, `BANS_NOT_ACCEPTED` | `wz profile --bans` in a terminal, and answer |
| `BANS_CHANGED` | Did you change `bans.json`? Then raise its `version` and type `wz profile --bans`. If not, find out who did. To take the change back, remove the file and type the same command |
| `BANS_BROKEN` | Repair what the message names. If it is `bans.json`, you can also remove it: `wz profile --bans` puts back what you accepted. If it is a file in `records/bans/`, restore it from a backup |
| `BAN_NOT_ENFORCED` | Word the ban in another way, or choose another agent for the step |
| `ABILITY_NOT_TRUE`, `CANNOT_GO_ON` | Nothing is lost: a new session went on. After an update of the agent: `wz doctor` says whether its version was tested |
| `MESSAGE_UNKNOWN` | Look at the named file below `state/messages/`, and find out who wrote it. Then remove it |
| `AGENT_NOT_TRIED` | Choose another agent for the step in the device settings |
| `SEVERE_ERROR` | Look at what the message names: which session, which record. Restore a changed record from a backup. Then `wz run --restart` |
| `LIMITS_USED_UP` | Read the handoff and the last diagnosis in it. Change the package, or return it with your reason |
| `STOP_REQUESTED` | Remove the file that the message names |
| `wz run` was cut off | Start it again with the same package. It goes on where the last one ended, on the same branch |
| `OUTCOME_OPEN` | Your decision is stored. Repair what the message names, then `wz review --outcomes` |
| `CHECKPOINT_FAILED` | The work itself lies in the worktree that the run names. Look whether a program holds one of its files, and whether the disk is full |
| `CONTEXT_UNKNOWN` | Nothing to repair. After an update of the agent: `wz doctor` says whether its version was tested |
| A finished package still has its worktree | Look at it, then `git worktree remove <folder>`. `wz` does not remove it yet |
| `INTERNAL` | A fault in `wz`. Keep the output with `--json`; it holds the place in the code |

All codes are in the [reference](reference/codes.md).
