# Trouble: what a stop means

A stop is an answer, not an obstacle. Read the message and its hint first: the hint often names the next command. With `--json` each fault has a `code` that never changes.

## Exit codes

| Exit | Means | Do |
|---|---|---|
| `0` | Done | Go on. Read the warnings all the same |
| `1` | Problems found: a check failed, the doctor found something, a difference is open | Repair what is named, or answer the difference. Then the same command again |
| `2` | Wrong use, or an invalid file | `wz --help <command>` for the words. For a file: the message names file and field, and `wz --guide create` has an example |
| `3` | Refused: somebody else holds it, or it is not allowed | Do not try another way to the same thing. Find out who holds it, or tell the owner what needs their yes |
| `4` | Not ready: something required did not run or is missing | Bring what is missing and repeat. "Not run" is never "passed" |
| `5` | Failure outside: Git, network, the system, or a fault in `wz`. The result may be unknown | Look what is there with `wz state` before you repeat anything |
| `6` | A limit is reached | Wait for the time that is named, or tell the owner |

## Stops and their answers

| You see | Do |
|---|---|
| `CHECK_FAILED` | Read the log that the hint names. Repair the cause, never the check |
| `CHECK_FAILED` of `wz.weaknesses` or `wz.secrets` | Repair it: a newer version, or a branch without the key. If it is old, or no secret at all, ask the owner: `wz --guide create`, "Known finding" |
| `KNOWN_FINDINGS_INVALID` | The list on the target branch has a fault, so nothing in it counts. Name the fault to the owner |
| `CHECK_NOT_RUN`, `NEED_ABSENT` | A program or a device is missing. Name it to the owner. Installing something needs a yes |
| `CHECK_UNSTABLE` | The same commit passed and failed. That counts as failed. Find out why, do not repeat it until it is green |
| `REASON_MISSING` | A test was weakened. Take that back. If it is really right: `wz check --reason <key> "<text>"`, and show the reason to the owner |
| `UNCOMMITTED` | Commit what belongs to the package. Ask about what you do not know |
| `NO_CLAIM`, `UNNAMED_SESSION` | Set `WZ_SESSION` and `WZ_AGENT` before the command, then `wz claim <package>` |
| `HELD` | Another session works on it. Leave it alone |
| `CLAIM_LOST` | Stop at once. Your commits stay. `wz state <package>` says who goes on |
| `CLAIM_UNKNOWN`, `CLAIM_PENDING` | The network failed. `wz claim <package> --resolve`, before anything else |
| `TAKEOVER_WAIT` | `wz claim <package> --takeover` again after the named time |
| A claim lasts longer than half an hour with several devices | `wz claim <package> --renew`. `wz check` also does it |
| `NOT_READY` | `wz check --status` says what is missing |
| `FINDING`, `NOT_MET` | `wz --guide drive`, "Review and decision", step 3 |
| `NO_VALID_ANSWER`, `NO_REVIEW` | The review gave no result. Once more; after the second time tell the owner |
| `DIFF_TOO_LARGE`, `PACKAGE_TOO_LARGE` | Propose to the owner how to split the package |
| `OUTSIDE_PACKAGE` | Files were changed that the package does not name. Take them back, or ask the owner for a wider package |
| `LIMITS_USED_UP`, `DIAGNOSIS_UNPROVEN` | Do not start it again. Show the owner the failure and the diagnosis in the handoff, and propose a changed package |
| `PLAN_FAULT`, `NEEDS_OWNER`, `NEW_DEPENDENCY`, `UNKNOWN_FACT` | Only the owner can settle this. Name it with your proposal |
| `SEVERE_ERROR`, `SESSION_PUSHED` | Change nothing. The owner looks at it, then types `wz run --restart` |
| `STOPPED`, `STOP_REQUESTED` | The owner asked for it. Do not remove a stop file yourself |
| `TARGET_BROKEN` | The target branch fails its own check. Propose a package that repairs it |
| `WAITS` | Something outside has to happen first. The package names it. Tell the owner |
| `NO_PERSON` | Only the owner can do this, at a terminal. Name the line to type |
| `BUDGET_USED` | The limit of the plan or of the budget is reached. The hint names when it starts again. The work is saved. Only the owner changes the budget |
| `NOT_IN_FOCUS` | This project does not start by itself. Only the owner names the core focus, or starts the session |
| `EXAM_FROM_INSIDE` | You may build, so you do not hold an exam. Tell the owner which line you wanted to type |
| `BUDGET_UNREADABLE`, `NO_BUDGET` | Tell the owner. The message names the file |
| `USAGE_UNREADABLE` | No session starts while nobody knows how much of the plan is used. Is the agent signed in? `wz doctor --agents` says so |
| `BANS_MISSING`, `BANS_NOT_ACCEPTED`, `BANS_CHANGED`, `BANS_BROKEN` | What the owner forbids does not hold, so no session starts. Do not touch the file. Tell the owner what the message says, and name the line to type: `wz profile --bans` |
| `MESSAGE_WAITS`, `MESSAGE_UNKNOWN` | A message of the owner waits for the next session; or a file there is not from the owner. Tell them, and touch neither |
| `AGENT_NOT_TRIED` | This agent has not passed a trial with Wizzed, so it gets no session. The owner chooses another one for the step |
| `BAN_NOT_ENFORCED` | This agent cannot keep to a ban, so it gets no session. Tell the owner which ban and why. They word it in another way, or another agent does the step |
| `PUSH_KEPT` | The commits may hold a secret. Tell the owner at once: a real key is exchanged at its maker first |
| `PREPARE_FAILED` | A command in `prepare` of the profile did not make the new worktree ready, so no session started. Read the log that the hint names and repair the cause. Another command needs the owner's yes, because the profile is protected |
| `GIT_SETTINGS_CHANGED`, `HISTORY_CHANGED`, `BRANCH_LEFT` | A session did what it was not allowed to. Nothing was pushed. Show it to the owner before the next run |
| `OBJECTIVE_CHANGED` | Commits on the branch of an objective did not come from `wz`. Leave the branch alone and show them to the owner |
| `GUARD_FOREIGN`, `GUARD_OFF` | A setting of the owner. Tell them, and change nothing |
| `ENGINE_MISSING`, `ENGINE_DAMAGED`, `START_SKILL_MISSING`, `GUARD_MISSING` | Propose `wz-install` to the owner. It repairs the present release |
| `START_SKILL_FOREIGN` | There is another skill named `wizzed`. It was not touched. Ask the owner whose it is |
| `INTERNAL` | A fault of `wz` itself. Keep the output and make a proposal: `wz --guide create`, "Something of Wizzed itself" |

## A difference
`wz state` found that reports and reality differ, for example a commit that no claim explains. Look at the places that it names. Then `wz state <package> --answer <key>` with one word:

| Word | When |
|---|---|
| `adopt` | You know that it belongs to this package. It is checked like everything else |
| `set-aside` | It does not belong here and is kept on a branch of its own. You make that branch: `wz` only writes your answer down |
| `repair` | It is wrong, and you will repair it |
| `owner` | You cannot know it. Then ask the owner |

## The installer
The owner agrees first: it changes what is installed.

| Command | Does |
|---|---|
| `wz-install` | Installs this release, or repairs it |
| `wz-install --from <folder>` | Looks in this folder before it asks the network |
| `wz-install --set <set>` | Also brings a set of further programs |
| `wz-install --back` | Goes back to the release before |
| `wz-install --remove` | Takes the start skill and the usage guard out of the settings of the agents. Only the owner decides that |
| `wz-install --json` | The answer in one line for a program |

In a CI, not for you: `wz check --ci --records <file>`, with the place of its evidence.

## When to stop and tell the owner
- The same failure came twice. Do not try a third time in the same way.
- A yes is missing, or a rule stands against the wish.
- Something is lost, a secret is visible, or a record does not fit to what is there. Change nothing more.
- You would have to guess.

Say what happened, what is safe, what you propose, and what you need. Do not hide a failure behind what did work.
