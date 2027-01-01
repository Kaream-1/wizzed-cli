# Commands, options and settings

## Every command
| Option | Does |
|---|---|
| `wz --help` | Lists the commands. With a command, `wz --help check`, only that one |
| `wz --guide` | Prints the driving guide of this release, for an agent that is asked to use Wizzed. With one word only that part: `start`, `drive`, `roles`, `find`, `create`, `design` or `trouble`; without a word `start`. Works in every folder and changes nothing. [How to](../use.md#let-an-agent-drive) |
| `wz --version` | Shows the version of `wz`. With `--json` also the runtime and the system |
| `wz --json` | Works with every command: the answer is one line of JSON, in the [form for all answers](formats.md#the-answer-of-every-command) |

## Commands
| Command | Does |
|---|---|
| `wz profile` | Shows the profile of the target branch and the facts that are unknown |
| `wz profile --check` | Also tries every need, names missing kinds of proof and of documentation, and reads the `wizzed.json` and the packs in the worktree. A named document that does not exist is an error |
| `wz profile --gaps` | Names what the project lacks in expertise: components without a pack or without an answer about their traits, standard packs that were left out, packs outside their range of versions, and missing tools. Shows the level of each component and pack. Changes nothing. [How to](../use.md#packs-and-levels) |
| `wz profile --level` | Takes 0, 1, 2 or 3, with `--reason` and either `--pack` or `--component`. Shows what it means, asks you, and records your decision. Only for a person at a terminal |
| `wz profile --pack` | With `--level`: the pack |
| `wz profile --component` | With `--level`: the component |
| `wz profile --reason` | With `--level`: what proves the level, or why it falls |
| `wz profile --bans` | Shows what no agent may do on this device, what each agent makes of it, and what is new or no longer forbidden. At a terminal it asks you for your yes to a new version. Without you it only shows, and ends with 4 while a yes is missing. Needs no project. [How to](../use.md#say-what-no-agent-may-do) |
| `wz profile --budget` | Shows what may start by itself on this device: the budget, the core focus, and the word to go on until the limit is consumed. Needs no project. [How to](../use.md#say-how-much-of-your-plan-wz-may-use) |
| `wz profile --focus` | With `--budget`: names the one project whose sessions start by themselves. Asks you at a terminal |
| `wz profile --until-consumed` | With `--budget`: this project goes on by itself up to 95 % of the week, until the weekly reset. Asks the agent for its usage, and you at a terminal |
| `wz profile --withdraw` | With `--budget`: `focus` or `until-consumed` is taken back. Asks you at a terminal |
| `wz check` | Runs the fast checks that match the changed files, in the worktree. For use while working |
| `wz check --final` | Runs all required checks in a clean copy of the commit, tries new tests on the old code, looks at the documents, looks for secrets and known weaknesses, and stores evidence. Needs a claim |
| `wz check --status` | Says whether the latest commit is ready and what is missing. Runs no check. If the profile names a command for the CI, it asks that |
| `wz check --ci` | The same as `--final` in a CI, without a claim. The evidence goes into a file, one line per check |
| `wz review` | Has a ready commit reviewed by a new session of an agent that may only read, checks its answer and writes the record. A protected change, and a careful one that touches sign-in, permissions, outside input, files, secrets or money, also gets a [security pass](../use.md#security-pass). Needs a claim. Uses the plan of the agent. A commit is reviewed once; after corrections in the files that the review named, only the difference is read |
| `wz review --packet` | Prints what the reviewer gets, for an agent that `wz` cannot start. Only for the general review; a warning says if the change also needs a security pass. Starts nothing and records nothing |
| `wz review --page` | Prints the approval page of the latest commit: what changes, its class, warnings, checks, findings, criteria, how to undo it, and what `wz` advises. Needs no claim. Records nothing |
| `wz review --decide` | Takes `accept`, `return` or `reject`. Shows the page, asks you, and records your answer about this commit. Only for a person at a terminal. It merges nothing. [How to](../use.md#decide-about-a-change) |
| `wz review --reason` | With `--decide`: why. For `return` and `reject` one of `wrong-behaviour`, `incomplete`, `not-wanted`, `poor-quality`, `too-large`, `unclear-page` and `other`; own words can follow a colon. Also needed, as free text, to accept although the review asks for repairs |
| `wz review --reviewer` | With `--decide accept`: the name of the qualified person who looked at a protected change. Without it such a change cannot be accepted |
| `wz review --outcomes` | Works out what became of each decided package, shows it, and stores what is new. Also names the packages that wait for a decision. Needs no claim and starts no agent. [How to](../use.md#see-what-became-of-the-work) |
| `wz review --lessons` | Lists what was learned from decided packages. Where one went otherwise than planned and no cause is proven yet, it starts one short session for each such package, which looks for the cause. That uses the plan of the agent. Needs no claim. [How to](../use.md#learn-from-the-work) |
| `wz review --lesson` | With `--proof`: the ID of the lesson that gets a form, such as `l-001` |
| `wz review --proof` | With `--lesson`: the form, as `check:<name of the check>`, or `rule:`, `document:`, `skill:` or `pack:` with a file. Run it in the branch that brings the form, after the commit. A check is tried on the faulty, the repaired and the last accepted states |
| `wz check --records` | With `--ci`: the file for the evidence. It only adds lines. Without it the file lies in `.wizzed/records/ci/` |
| `wz check --reason` | Takes the key of a report about tests and one text in quotation marks: why a test was weakened, or why a new test rightly passes on the old code. Needs a claim. The reason stands in the journal |
| `wz check --impact` | Takes one or more files: names the files and tests that use them, over any number of steps, in the present state of the worktree. A help for searching, never a proof. Needs `impact` in the profile |
| `wz claim <package>`, short `wz claim` | Compares what is reported with what is there, then holds the package for this session. Differences that concern it must be answered first |
| `wz claim --release` | With the package: gives it back. Only the session that holds it can |
| `wz claim --status` | With the package: shows who holds it |
| `wz claim --renew` | With the package and a coordination repository: tells the other devices that the holder is still there. Every `wz check` does so by itself after 10 minutes |
| `wz claim --takeover` | With the package and a coordination repository: replaces a holder that is gone. The first call begins to watch the claim; it succeeds once this device has seen it unchanged for 30 minutes |
| `wz claim --resolve` | With the package and a coordination repository: finds out how a claim ended whose network failed, and finishes it |
| `wz state` | Shows packages, how their state is known, what the owner decided and whether that was merged, commits on the target branch without the owner's yes, differences and the next step. With a package, only that one |
| `wz state --verify` | Runs the checks of finished packages again if their files changed since |
| `wz state --answer` | Takes the key of a difference and one word: `adopt`, `set-aside`, `repair` or `owner` |
| `wz state --all` | Shows all projects that stand in the device settings: what waits for you, packages in work and who holds them, warnings, the newest sessions and the last known limits, each with its age. Works in any folder, asks no agent and changes nothing. Stands alone. Refused in a session that `wz` started. [How to](../use.md#look-over-all-projects) |
| `wz run` | Needs `--watch` or `--dry` with the name of a package, `--objective` with `--watch`, `--tell` with the name of a package and a text, or `--stop` or `--restart` without a name |
| `wz run --watch` | Builds the package with sessions of an agent, in a worktree of its own: asks you first, saves checkpoints, changes the session when its context is full, collects the commits, pushes them, runs the final check, has the commit reviewed, repairs or diagnoses what fails within limits, and shows the page for your decision. Needs a person at the terminal. [How to](../use.md#build-a-package-while-you-watch) |
| `wz run --objective` | With the ID of an approved objective and `--watch`: asks once, then builds one package after the other, merges each into the branch of the objective after its final check and its review, repairs what was taken out again, brings in the target branch once a day, and pushes. When all packages of a milestone are in, it runs all checks together, lets a session that built nothing use the product, makes a package of what is wrong, and otherwise offers the milestone on a branch of its own. A package that stops lets the others go on. If the plan does not fit, a session corrects it inside the mandate; what lies outside becomes a card. Ends when nothing can start, at a stop or at a limit, and says why. Needs a person at the terminal. [How to](../use.md#agree-on-a-larger-piece-of-work) |
| `wz run --dry` | Shows branch, next step, model and what the session would be told about this package, without the text of the skill `build` that follows it. Starts nothing, changes nothing and does not read the usage |
| `wz run --tell` | With the name of a package and a text between quotation marks, at most 4000 characters: a message of the owner for the session of this package. Says in which way it arrives, and whether it was written already. Widens nothing. Refused for a finished package, from a session and without a person at the terminal. [How to](../use.md#build-a-package-while-you-watch) |
| `wz run --stop` | Asks the run that works in this project to stop. It ends its session and saves the work |
| `wz run --restart` | Lets runs start again after a severe error. Shows what happened and asks. Needs a person at the terminal |
| `wz next` | Shows the next step in this project with its command, what else can start, and why the rest waits. Finishing comes before starting; then priority counts, then the longest chain of packages that wait for this one. Without an open objective also what the product plan needs next. Changes nothing |
| `wz early` | Early warning for a session that a person starts by hand. Needs the name of an agent. The agent calls it and gives the event over standard input; the answer is in the form of that agent: the state at the start of a session and after its conversation was shortened, or the refusal of an edit without a claim. Empty in a project that has not joined, and in a session that `wz` started. Changes nothing. [How to](../use.md#let-an-agent-drive) |
| `wz early --settings` | Prints the entry for the settings of the project, and the file it belongs into. Writes nothing |
| `wz guard` | The usage guard for sessions that a person starts. Needs the name of an agent. The agent calls it at the start and the end of a turn and gives the event over standard input. It can run for days beside the session, and ends with a text for it: save the work, go on, or hand over to a new session because the context is full. Silent beside another guard and in a session that `wz` started. Changes no project. [More](../operate.md#the-usage-guard) |
| `wz guard --settings` | Prints the entry that the installer places, and its file. Writes nothing |
| `wz objective --check` | Looks for faults in contracts, plans, goals and interface contracts. Drafts in the worktree count first. Of what is new or changed against the target branch it also looks at package files, the specifications that packages name, the current description, and records that compare options. With the name of an objective or of a package, only that one; interface contracts are always looked at. Changes nothing |
| `wz objective --status` | Shows what the owner approved on the target branch, why something is not approved, the state of each objective and package, how much is finished, what stands on the branch of an objective, and which work has no goal. Also how often the plan was corrected, and how many of these corrections lie in an accepted milestone. With the name of an objective, only that one. Changes nothing |
| `wz objective --cards` | Shows the questions that only the owner can answer, each with its options, what each one does, and what waits for it. Also names a question that got the same answer three times. With the name of an objective, only that one. Changes nothing |
| `wz objective --answer <card> <option>` | Records the owner's answer to a card, once, after a question at the terminal. Changes no contract and no plan; the next `wz run --objective` goes on with it |
| `wz objective --assumptions` | Shows what was assumed because nobody said it, the one that you would most likely change first: what happens if it is wrong, the way back, and what depends on it. Also what the next commission has to ask. With the name of an objective, only that one. Changes nothing |
| `wz objective --wrong <objective> <assumption>` | Records that an assumption is wrong. `--reason` says what is right. The next `wz run --objective` makes a package of your words. Needs a person at the terminal |
| `wz objective --trace <id>` | Follows each acceptance item to its packages, sessions, commits, evidence and reviews, and each commit on the branch of the objective back to an item. Ends with the gaps: a commit without a package, an item that is built and has no evidence or that no package works on, and a package that serves no item. Changes nothing |
| `wz objective --page` | Shows the milestone of this objective that waits for you, or the last one that was offered: what users can do now, each item with its proof, protected changes first, warnings, packages, open points, cost, and how to undo it. Changes nothing |
| `wz objective --decide` | Records your answer about this milestone: `accept`, `return` or `reject` after the ID. It does not merge. Needs a person at the terminal. [How to](../use.md#agree-on-a-larger-piece-of-work) |
| `wz objective --reason` | With `--answer`: your words for the next session. The options `another-way`, `go-on` and `answer` need them. With `--wrong`: what is right instead. With `--decide`: for `return` and `reject` a reason from the list on the page and your words, `"<reason>: <your words>"`. For `accept` needed only if an item is not proven |
| `wz objective --reviewer` | The name of the qualified person who looked at it. With `--answer`: a yes to a protected step needs one. With `--wrong` it can be left out. With `--decide accept`: needed if something protected changed |
| `wz objective` | Needs one of `--check`, `--status`, `--cards`, `--answer`, `--assumptions`, `--wrong`, `--trace`, `--page` and `--decide` |
| `wz commission --check` | Names in one list everything that is missing in the [commission](formats.md#a-commission-wizzedcommissionjson) as it lies in the worktree. A key in the file is an error. Changes nothing |
| `wz commission --page` | Prints the commission on the target branch for the owner: goal, limits, what `wz` may do alone, what stays the owner's, and what is missing. Changes nothing |
| `wz commission --status` | Whether the commission counts and why not, how much of its limits is given to contracts and used, each contract made from it, and every step that `wz` took under it. Changes nothing |
| `wz commission --decide` | Records the owner's answer to exactly this commission: `accept`, `return` or `reject`. It refuses `accept` while something is missing. `return` and `reject` end an earlier yes from the next step on. Needs a person at the terminal |
| `wz commission --contract <draft>` | Makes a contract with its mandate from the draft, on the branch `wz/commission/<id>`. What the draft leaves out comes from the commission; what exceeds it is refused. No session can do this |
| `wz commission --reason` | With `--decide`: for `return` and `reject` a reason and your words, `"<reason>: <your words>"` |
| `wz commission` | Needs exactly one of `--check`, `--page`, `--status`, `--decide` and `--contract` |
| `wz plan --check` | Looks for faults in the product plan as it lies in the worktree, and compares it with what the owner accepted. Changes nothing |
| `wz plan --index` | Writes the index of all requirements. Refuses to overwrite a file that something else wrote |
| `wz plan --order` | Works out the earliest step of each work package and sorts the rows. A plan that is still new also gets its package IDs in this order |
| `wz plan --status` | For each phase what is proven, in work, open and without an objective; the open decisions, first the one that most requirements wait for; which packages can start now, and what the others wait for. Reads the target branch. Changes nothing |
| `wz plan --adopt` | Takes the path of a plan that exists already. Names what is missing and proposes the additions on the branch `wz/plan-adopt`. No file of the worktree changes |
| `wz plan --draft` | Takes files and folders with what the owner said, and writes the plan of the whole product on the branch `wz/plan-draft`: one session and one commit for each step. Stops for the owner's answers and at the page. Without names it goes on where it stopped. After `--decide return` it works the owner's words in |
| `wz plan --answers <file>` | With `--draft`: the owner's answers to the questions. An empty file leaves all of them open as the owner's decisions |
| `wz plan --whole` | With `--draft`: a plan of the whole product, although the wish is smaller |
| `wz plan --understand <phase>` | Two sessions read this phase and nothing else, and a third one compares what they would build. Names each place that they understand differently. Changes nothing in the plan; the same words are tested only once |
| `wz plan --page` | The page for the owner: the draft that waits, otherwise the plan of the present commit. Changes nothing |
| `wz plan --decide accept`, `return` or `reject` | Records what the owner decides about exactly this commit. Only at a terminal. A plan with a fault cannot be accepted |
| `wz plan --reason` | With `--decide`: the reason. `return` and `reject` always need it, `accept` if findings remain or nobody else looked at the plan |
| `wz plan` | Needs exactly one of these options |
| `wz release` | Needs `--exam`. More of it comes later |
| `wz release --exam` | Shows the exams of this project, or the one that you name: each line with its mark, its value and where that comes from. Before the delivery it says neither what the hidden tests are about nor that trouble is planted. Changes nothing. [How to](../use.md#hold-an-exam-about-a-whole-product) |
| `wz release --prepare` | With `--exam <name>`: takes the [file about the exam](formats.md#an-exam-examjson) and lets a session that builds nothing write the hidden tests from the brief |
| `wz release --start` | With `--exam <name>`: fixes the marks, and the checksums of the tests and of the planted trouble. Before the build |
| `wz release --run` | With `--exam <name>` and `--commit`: looks whether the hidden tests were seen, then runs them on the delivered product. A test that could not run is tried again by the same command |
| `wz release --commit` | With `--run`: the commit that was delivered. It stays the same for this exam |
| `wz release --address` | With `--run`: where the product runs, if it does |
| `wz release --measured` | With `--exam <name>`: records the values in this [file](formats.md#an-exam-examjson) |
| `wz release --judge` | With `--exam <name>`: the name of the person who judges. Without `--accepts` it shows what they look at, and puts the product into a folder of its own |
| `wz release --accepts` | With `--judge`: `yes` or `no`. Needs `--reason` and a person at the terminal. There is one answer |
| `wz release --reason` | With `--accepts`: why |
| `wz release --second-maker` | With `--exam <name>`: an agent of another maker than the one that built judges. Only if the device settings allow it for this project |
| `wz doctor` | Looks for faults of the installation and of the project: engines, their published weaknesses, Git, profile, needs, waiting time and install scripts of its package managers, the agents on this device, their versions, their start skill and their usage guard, and agents in the CI that a text from outside can reach. Also shows [whether the project learns](../use.md#learn-from-the-work). Changes nothing |
| `wz doctor --agents` | Only the [register of agents](formats.md#the-register-of-agents): for each one that `wz` knows its version, whether it is signed in, its trial, what it can do, its models and its limits. Asks the agents, so it takes up to half a minute. What is wrong with one is a warning. Changes nothing |
| `wz doctor --isolation` | Opens the [isolation](../use.md#isolate-the-sessions) of each agent three times, for a session, an installation and a check, tries to get out of it, and removes it again. If the project names a workplace file, it is built and its tools are asked for their versions. Takes a few minutes; the very first time about ten minutes longer. Exit code 3 if one of them does not hold |

## The installer
`wz-install` is `install\install.cmd` on Windows and `sh install/install.sh` on Linux.

| Option | Does |
|---|---|
| `wz-install` | Installs this release or repairs it: engines that are missing or damaged are fetched again. Also puts the start skill `wizzed` where each agent on this device looks for its skills, and the usage guard into its settings |
| `wz-install --from` | Takes a folder in which files are looked for before the maker is asked |
| `wz-install --set` | Also installs this set of engines. Can be given several times. A set stays chosen |
| `wz-install --back` | Uses the release before the present one again. Stands alone |
| `wz-install --remove` | Takes the start skill and the usage guard out again. The folder `.wizzed` stays. Stands alone |
| `wz-install --json` | The answer as one line of JSON |

## Settings
| Setting | Meaning |
|---|---|
| `WZ_SESSION` | Variable: the name of this session. A claim belongs to it |
| `WZ_AGENT` | Variable: which agent works. Without both, the caller counts as a person |
| `WZ_MODEL` | Variable: which model works. It is written into the evidence |
| `WZ_PROCESS` | Variable: the process number of the session, so that a claim of a session that ended is noticed |
| `WZ_BRANCH` | Variable for a CI that checks out a commit without its branch: the name of the branch. `wz/<package>` tells whose work it is |
| `WZ_IMPACT_DATA` | Variable that `wz` gives to the commands of `impact` in the profile: the folder for their data. It is outside the project |
| `wizzed.targetBranch` | Setting of Git in the project: the target branch, if the remote repository does not tell it or another one is wanted |

The settings of the device are in [`config.json`](formats.md#device-settings-configjson).
