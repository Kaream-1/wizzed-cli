# Changes

What each version changes for its users. The newest is on top.

## 0.1.0, not released yet
- `wz profile` shows the profile of a project and checks it.
- `wz check` runs the checks of the project; with `--final` in a clean copy, with stored evidence and the class of the change.
- `wz claim` and `wz state`: who works on what, what is proven, and where reports and reality differ.
- Claims for several devices: with `coordination.repository` in the device settings `wz claim` holds a package for all of them, in a branch and worktree of its own. `--takeover` replaces a holder that is gone, `--resolve` clears a claim whose network failed. Tried on one computer so far, not over GitHub.
- `wz plan`: the plan of a whole product as code. It checks the plan, writes its index, sorts its packages, shows what is proven and what can start, and takes over a plan that exists.
- `wz doctor` and the installer, with outside programs in fixed versions.
- New parts and copied components are compared with the rules in `.wizzed/intake.json`: waiting time, install scripts, licence, care. `wz doctor` reports package managers without these settings.
- `deno.lock` is read too. Parts of JSR and code from an address cannot be compared with known weaknesses: a warning says so, and each new one needs the owner's yes.
- `wz check --ci`, a template for GitHub and a release with a checksum: the CI runs the same final check. If its result differs from that of the device, the CI counts.
- `wz doctor` names agents in the CI that a text from outside can reach while they may write or see a secret.
- `wz doctor` also names the agents on this device that `wz` can start, and says if a version is too old. The device settings can say which agent and model does which step.
- `wz run <package> --watch` builds a package with one session of an agent while you watch: own worktree, no push right for the session, then push and final check by `wz`. It can be cut off at any point and goes on with the next start. `--dry` only shows what would happen.
- `wz run` saves what a session has not committed as a checkpoint, every five minutes and before each stop, and brings it back if the worktree is lost. When the context of a session is full, a new one goes on by itself, up to three times in a package. The journal says what each session did, and a session is told which ways already failed and which decisions hold.
- Programs that a session writes into the settings of Git in the project do not run with the rights of `wz`: filters, hooks, a file monitor, merge drivers, programs that sign, programs for the way to the remote repository and for the housekeeping of Git. `wz` does no housekeeping of its own in a project any more; your own commands of Git still do. Your own programs, and those that stood there before the session, go on working. If a session was cut off and these settings changed, the next `wz run` stops once and says so. A takeover from another device does the same.
- `wz early <agent> --settings` prints an entry for the settings of a project. With it a session that you start by hand gets the true state at its start and after its conversation was shortened, and an edit without a claim is refused. It is an early warning, not a lock.
- A package whose criteria grew after its proof no longer counts as finished: a check proves only what the package asked for at that commit. `wz state --verify` runs it again.
- `wz check --impact` names the files and tests that use a file. It is a help for searching and changes no result.
- Documentation: missing kinds are named. Links, marked examples and entry points are checked, and only a fault that the change brings fails.
- The final check says when new tests also pass on the code from before the change, and when tested code changed without a test. `wz profile --check` and the final check name components without a check of behaviour or of security. None of this stops a change.
- `wz objective`: contracts, plans, goals and interface contracts have a fixed form. `--check` names their faults, `--status` shows what the owner approved and which work has no goal. `--status` also shows what stands on the branch of an objective, and commits there that `wz` did not make. No command carries out an objective yet.
- One current description of what a product does, by area, in `docs/behaviour/`. A change says first what it adds, changes and removes, and where each sentence comes from; the final check compares the description with it. `wz objective --check` also looks at these texts and at drafts of single packages, and it reports a choice between options that harms a named quality without a reason. `wz plan --check` warns if a plan does not say what the product must be especially good at.
- `wz review` has a ready commit reviewed by a new session that can only read. Something that a user sees counts as proven only with a check of the started product or a picture of it. `--packet` prints what a reviewer gets.
- `wz review` adds a security pass to protected changes and to careful ones that touch sign-in, permissions, outside input, files, secrets or money. Another session tries to refute each serious finding. The record and the page say what the pass did not look at, and without the pass such a change cannot be accepted.
- `wz review --page` shows the owner one page about a change, and `wz review --decide` records the answer: accept, return or reject, only by a person at a terminal. A protected change needs the name of a qualified reviewer. `wz state` says whether accepted work reached the target branch, also after a squash merge, and lists every other commit there.
- `wz review --outcomes` shows what became of each decided package: attempts, repairs, findings, tokens, the decision, and later changes to accepted work. What nobody knows is called unknown.
- `return` and `reject` need a reason from a list, with own words behind a colon if wanted: `--reason "incomplete: <text>"`. Free text alone is refused now.
- The own memory of an agent is off in every session that `wz` starts. An agent that cannot switch it off is named by `wz doctor` and may not review.
- Packs: a skill with a file `pack.json` adds checks, rules for the class and marks of weakened tests to the components that name it. It cannot take anything away. `wz profile --gaps` names missing packs, open traits and missing tools and shows a level for each component; `wz profile --level` records a level, only by a person at a terminal.
- The first pack that comes with Wizzed, `interface`: a component that names it gets checks of its design file, translations, accessibility, use of the design file, and right-to-left pages. It needs a file `interface.json` in the component. None of its checks claims conformance with WCAG 2.2.
- In a pack, `{component}` in the probe of a need asks for each component on its own, and `wz:runtime` starts a script of the pack with the runtime of `wz`.
- Findings in `.wizzed/findings/`: `wz check` refuses a confirmed one without evidence, with evidence that is gone, or about something that was not found without a complete search.
- A check can use a browser or, on Windows, a tool for desktop programs (`engines`), and keep pictures (`pictures`).
- An agent finds Wizzed by its name: the installer places a small start skill, and `wz --guide` prints the driving guide of the release in six parts, with a valid example of each file that a project can need. `wz doctor` says if an agent has no start skill.
- Commands are faster on Windows: Git is started once per question instead of twice, and what lies in a commit is read once.
