# Find: where each thing lies

Where a command answers, ask the command. A file of `wz` can be out of date, half of the truth, or of another project. `~` stands for the folder of the user.

## Which command answers which question

| Question | Command |
|---|---|
| Where does the project stand, and what is next? | `wz state` |
| How do all projects of this device stand, and what waits for the owner? | `wz state --all` |
| Which package comes next, and why do the others wait? | `wz next` |
| What is known about one package? | `wz state <package>` |
| What does the usage guard write into the settings of the agent? The installer places it; you add nothing | `wz guard <agent> --settings` |
| What belongs into the settings of the project, so that each session you start by hand gets the state and a warning before an edit without a claim? | `wz early <agent> --settings` |
| Do the finished packages still hold after other files changed? | `wz state --verify` |
| Which rules does the project have? | `wz profile` |
| Is the profile right, and is everything there that it needs? | `wz profile --check` |
| Which expertise does the project lack, and how far can each part be trusted? | `wz profile --gaps` |
| Do my changes pass so far? | `wz check` |
| Is this commit ready, and what is missing? | `wz check --status` |
| What uses this file? | `wz check --impact <file>` |
| Who holds this package? | `wz claim <package> --status` |
| What would a run do and tell its session? | `wz run <package> --dry` |
| What has the owner to decide, and on what ground? | `wz review --page` |
| What does a reviewer get to read? | `wz review --packet` |
| What was learned from earlier packages? It may start a session for a cause that is missing | `wz review --lessons` |
| What did the owner approve, how far is an objective, what stands on its branch, and which work has no goal? | `wz objective --status` |
| Which questions of a running objective wait for the owner? | `wz objective --cards` |
| What was assumed because nobody said it, and how is it changed? | `wz objective --assumptions` |
| Which packages, commits and proofs belong to each point of the contract, and what has no place? | `wz objective --trace <id>` |
| Which milestone waits for the owner, and what is proven of it? | `wz objective --page <id>` |
| What is missing before the owner can sign one commission for the whole product? | `wz commission --check` |
| Does the commission count, and what did `wz` do under it? | `wz commission --status` |
| Are contract, plan, goals, draft packages and the specification of a change without a fault? | `wz objective --check` |
| What does the product do now? | None: read `docs/behaviour/`, or the folder that the profile names under `behaviour` |
| What of the product plan is proven, and which packages can start? | `wz plan --status` |
| Is the product plan without a fault? | `wz plan --check` |
| Which product plan waits for the owner, and what do they have to know? | `wz plan --page` |
| Can a later phase of the product plan be misunderstood, before it starts? | `wz plan --understand <phase>` |
| How does the exam of the whole product stand? | `wz release --exam` |
| What may no agent do on this device? | `wz profile --bans` |
| Which project may start sessions by itself, and how far? | `wz profile --budget` |
| Is Wizzed healthy? | `wz doctor` |
| Which agents are on this device, is one signed in, and what can it do? | `wz doctor --agents` |
| Does the isolation hold, in which work starts by itself? It takes minutes | `wz doctor --isolation` |
| Which release is this, and which words does a command take? | `wz --version`, `wz --help <command>` |

## Kinds of file
"You" means: you may draft it. What counts is the file on the target branch, with the owner's yes. What `wz` writes, nobody changes by hand.

| Kind of file | What it is | Lies in | Written by | Read it with |
|---|---|---|---|---|
| `profile` | What the project is, its checks and rules | `wizzed.json` | You | `wz profile` |
| `package` | One piece of work with its criteria | `.wizzed/packages/<id>.json` | You | `wz state <package>` |
| `contract` | What the owner wants from a larger piece of work, and what it may touch | `.wizzed/objectives/<id>/contract.json` | You | `wz objective --status` |
| `commission` | The one yes of the owner to a whole product: goal, limits, accounts and judges | `.wizzed/commission.json` | You, in the owner's words | `wz commission --page` |
| `plan` | The packages of an objective | `.wizzed/objectives/<id>/plan.json`; once `wz` has started the objective, on its branch `wz/obj/<id>` | You | `wz objective --check` |
| `scored-examples` | Questions with right answers for a product that shows answers of an AI model | Where its check names it | You, with the pass mark from the owner | `wz check` |
| `journeys` | What users do with the product, and which document explains it | `journeys.json` | You | `wz objective --page <id>` |
| `plan-review` | What others found in a product plan before the owner sees it | `~/.wizzed/records/product-plans/<project>/` | `wz` | `wz plan --page` |
| `hidden-checks` | Checks of the owner that nobody who builds may know | `~/.wizzed/records/hidden/<id>/` | The owner. Never read them and never ask what they do | Only the result: `wz objective --page <id>` |
| `exam-plan` | What an exam about the whole product asks, fixed before the build | Outside of every repository | The person who holds the exam. If you build, never look for it | `wz release --exam` |
| `exam-tests` | The hidden tests of an exam | `~/.wizzed/records/exams/` | A session that builds nothing. Never read them and never ask what they do | Only the result: `wz release --exam` |
| `exam-measured` | What a person measured after the delivery | Beside `exam-plan` | The person who holds the exam | `wz release --exam` |
| `exam` | The record of all exams of a project | Branch `exams/<project>` of the coordination repository, or `~/.wizzed/records/exam-records/` | `wz` | `wz release --exam` |
| `goals` | What the owner wants to reach with the project | `.wizzed/goals.json` | You, in the owner's words | `wz objective --status` |
| `interface` | What two components rely on | `contracts/<name>.json` | You | `wz objective --check` |
| `intake` | Which new parts from outside may come in | `.wizzed/intake.json` | You | `wz doctor` |
| `third-party` | Which code was copied into the project | `third-party.json` | You | `wz check --final` |
| `target` | What may be done to a running product, for example an attack on its test copy | `target.json` in the component | You, with the owner's yes. It counts only on the target branch | `wz check --final` |
| `pack` | What `wz` and an agent should know about a technology, a product, an industry or a practice | `.agents/skills/<pack>/pack.json` | You | `wz profile --gaps` |
| `finding` | A fact that somebody found out, with its evidence | `.wizzed/findings/<id>.json` | You | `wz check` |
| `known-findings` | Which old findings the owner leaves for now, and until when | `.wizzed/known-findings.json` | You, with the owner's yes for each entry | `wz review --page` |
| `config` | Settings of this device: its name, a shared repository, the model for a step | `~/.wizzed/config.json` | You, with the owner's yes | `wz doctor` |
| `bans` | What no agent may do on this device | `~/.wizzed/bans.json` | The owner. You may propose words for it in the conversation | `wz profile --bans` |
| `bans-yes` | The owner's yes to one version of the bans | `~/.wizzed/records/bans/` | `wz` | `wz profile --bans` |
| `card` | A question that only the owner can answer, from a running objective | `~/.wizzed/state/cards/` | `wz` | `wz objective --cards` |
| `assumptions` | What the sessions of an objective took as given, each with its way back | `.wizzed/objectives/<id>/`, on the branch of the objective | `wz` | `wz objective --assumptions` |
| `deviations` | Where packages left the contract, a decision, an interface contract or their goal, and who allowed it | `.wizzed/objectives/<id>/`, on the branch of the objective | `wz` | `wz objective --page <id>` |
| `claim` | Who holds a package | `~/.wizzed/state/claims/` | `wz` | `wz claim <package> --status` |
| `journal` | What was begun and ended, in order | `~/.wizzed/state/journal/` | `wz` | `wz state` |
| `evidence` | The result of each check for one commit | `~/.wizzed/records/evidence/` | `wz` | `wz check --status` |
| `recovery` | What a session found when it took up a package | `~/.wizzed/records/recovery/` | `wz` | `wz state <package>` |
| `review` | What the reviewer found | `~/.wizzed/records/reviews/` | `wz` | `wz review --page` |
| `decision` | What the owner decided about which commit | `~/.wizzed/records/decisions/` | `wz` | `wz state` |
| `step` | What `wz` did because the commission allows it. No session writes one | `~/.wizzed/records/steps/` | `wz` | `wz commission --status` |
| `milestone` | What the last look at a milestone found | `~/.wizzed/records/milestones/` | `wz` | `wz objective --page <id>` |
| `outcome` | What became of each decided package. Nobody edits it: it can be made again from the other records | `~/.wizzed/records/outcomes/` | `wz` | `wz review --outcomes` |
| `lesson` | What was learned from a package, and the form that keeps it. Its text is no rule: only its form counts | `~/.wizzed/records/lessons/` | `wz` | `wz review --lessons` |
| `usage` | How much of the plan of an agent is used | In the evidence of a run | `wz` | `wz run <package> --watch` |
| `envelope` | The form of every answer with `--json` | Nowhere, it is printed | `wz` | `wz state --json` |
| `workflow` | The steps of a package, a repair and an objective | `<release>/workflows/` | Wizzed | `wz next` |
| `adapter` | How `wz` speaks with one agent | `<release>/adapters/` | Wizzed | `wz doctor` |
| `engines` | Which outside programs belong to the release | `<release>/engines/engines.json` | Wizzed | `wz doctor` |

Without a format of its own: the handoff of each run, a text for people, in `~/.wizzed/records/handoff/`; the output of checks in `~/.wizzed/logs/`; the worktrees of runs in `~/.wizzed/worktrees/runs/`; the product plan in `docs/plan/`, the current description of the product in `docs/behaviour/`, both elsewhere if the profile says so; the specification of a change, where `source` of its package says.

## Skills
They come with the release. `wz` gives a session what it needs. You do not copy them into a project.

| Skill | For | Lies in |
|---|---|---|
| `wizzed` | Finding this guide | `<release>/skills/wizzed/` |
| `spec` | You, before something new or a change of behaviour is built: what it has to do, and the draft for the owner | `<release>/skills/spec/` |
| `design` | You, before something new or a choice that is costly to take back: options, a way back, and what follows from it | `<release>/skills/design/` |
| `build` | The session that builds one package. `wz run` puts it behind the packet | `<release>/skills/build/` |
| `debug` | Finding and proving the cause of a failure, then repairing it. `wz` does not hand it out by itself yet: read it when something fails | `<release>/skills/debug/` |
| `review` | The session that reviews one commit | `<release>/skills/review/` |
| `security` | The security pass: one session looks for faults, another tries to refute them | `<release>/skills/security/` |

## Never look here for the state
Your own memory, an old handoff, a chat, a name of a branch, a message of a commit. They can be right. Only `wz state` compares them with what is there.
