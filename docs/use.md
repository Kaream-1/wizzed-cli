# Using wz

How to reach each goal. What each command and option does is in the [reference](reference/commands.md); how to install is in the [README](../README.md).

## Let an agent drive
Say to your agent what you want, and name Wizzed: "use Wizzed to build this". The installer has put a small skill into the folder where the agent looks for skills of all projects. It tells the agent one thing: read `wz --guide start`.

From then on the agent finds out where the project stands, writes drafts, starts the commands and explains the results. It names the lines that only you can type: starting a watched run, and [your decision](#decide-about-a-change).

- **In a project with a `wizzed.json`** you need not name Wizzed. Add the text of [agents-block.md](../templates/agents-block.md) to the `AGENTS.md` of the project. Then an agent without the skill finds the way too, for example on a computer in the cloud.
- **An agent that you installed after Wizzed** has no start skill yet. `wz doctor` says so; run the installer again.
- **Early warning.** `wz early <agent> --settings` prints an entry for the settings of the project, for example `wz early claude --settings`. With it a session that you start by hand gets the true state at its start and again after its conversation was shortened, and an edit without a claim is refused. Drafts, ignored files and files outside of the project stay free. `wz` never writes into the settings of an agent: you or your agent add the entry and merge it. It is help and no lock: a command in the shell can still change a file. Without a claim nothing becomes ready, with or without this entry.
- **Usage guard.** The installer places it, and you do nothing for it. In every session that you start, in any folder, it looks how much of your plan is used. At 90 % of the 5-hour window or 95 % of the week the session saves the state of its work, and after the reset it goes on by itself. For that it has to stay open, and the computer awake. A session that has grown very long hands its work over to a new one. [More about it](operate.md#the-usage-guard).
- **If the agent does not begin with the guide,** tell it to run `wz --guide start`, with the full path of `wz`.

## Prepare a project
1. Write a profile, `wizzed.json`, in the root of the project. Its fields are in [formats](reference/formats.md#the-project-profile-wizzedjson); [format examples](reference/format-examples.md) has a complete one.
2. Run `wz profile --check`. It names faults of the file, needs that this computer does not have, and kinds of documentation that are missing.
3. Bring the profile onto the target branch. Only the profile there counts. A branch cannot relax its own rules.

If Git does not know the target branch, name it on this device:
```powershell
git config wizzed.targetBranch main
```

## Prove that a change is ready
1. Work on an own branch.
2. Hold the package: `wz claim p-012`. Unless your agent does it, set `WZ_SESSION` and `WZ_AGENT` before, so that `wz` can tell sessions apart.
3. While working, run `wz check`. It runs the fast checks that match your files. This never makes a commit ready.
4. Commit, then run `wz check --final`. It runs every required check in a clean copy of the commit and stores the evidence.
5. `wz check --status` says whether the latest commit is ready, and what is missing.
6. `wz review` has the ready commit reviewed by a new session that can only read. It answers each criterion, says whether the change is well built, and names each fault with place and reason. A criterion about something that a user sees is met only if the started product shows it: by a check of the stage `journey`, or by a picture that a check takes (`pictures`). Some changes also get a [security pass](#security-pass).
7. Give the package back: `wz claim p-012 --release`. The owner then [decides](#decide-about-a-change).

## Security pass
`wz review` adds it by itself if the change is protected, or if it is careful and touches sign-in, permissions, outside input, files, secrets or money. An ordinary change never gets one. Which paths are careful stands in the profile, so name yours there.

1. A new session looks only for security faults. Each finding says who gets in and where, the way from there, and the harm.
2. If a finding is critical or major, another session tries to refute it, unless you have [left it for now](#leave-a-finding-for-now). `refuted` needs the place in the code that prevents the harm, and does not count any more. `confirmed` and `hypothesis` count: repair them.
3. The record and the page say what the pass did not look at.

Nobody attacks the running product; both sessions only read. Without its pass such a change cannot be accepted. If the pass could not finish, start `wz review` again: it makes only what is missing.

## Several devices
1. Make a private repository that all devices can reach, and write its address into `.wizzed/config.json` of each one: `"coordination": { "repository": "…" }`. It may be empty: `wz` then gives it a branch `main`, which has to stay its main branch. Each device needs to be signed in to it, so that Git asks for nothing.
2. `wz claim p-012` now holds the package for all of them. It makes a branch and a worktree and says where to work.
3. If the holder is gone: `wz claim p-012 --takeover`, and the same again after 30 minutes. The work goes on from the last commit that was pushed.

**"Not run" is not "passed".** A check that could not run keeps the commit from being ready. The reason stands behind it.

## Decide about a change
You decide as the owner, at a terminal, in the folder where the commit is checked out. An agent can prepare the page, but not answer for you.

1. `wz review --page` shows one page: what changes, how much care it needs, warnings, checks, findings, criteria and how to undo it. It ends with a recommendation.
2. Look at the warnings marked "!" first. They concern this change. Those marked "-" say how far the proof reaches in this project, for example that there is no CI.
3. Answer. The page is shown again, and only `y` or `yes` records the answer:

| Answer | Then |
|---|---|
| `wz review --decide accept` | The commit counts as accepted. Merge it yourself; `wz` never merges |
| `wz review --decide return --reason "<reason>: <your words>"` | The package is open again. The next `wz run` tells its session your reason |
| `wz review --decide reject --reason "<reason>: <your words>"` | The package stays closed. Its branch is left as it is |

The reason is one of `wrong-behaviour`, `incomplete`, `not-wanted`, `poor-quality`, `too-large`, `unclear-page` and `other`. Your own words are optional: `--reason incomplete` is enough. But they help the next session.

- **Accepting needs a ready and reviewed commit,** with its [security pass](#security-pass) where one is needed. For a protected change also name the qualified person who looked at it: `--reviewer "<name>"`. `wz` cannot know whether that person really looked.
- **You can change your mind.** The last answer about a commit counts, and the earlier ones stay in the record.
- **After the merge,** `wz state` says whether exactly the accepted work arrived, also after a squash merge. Every other commit since your first decision is listed as not accepted. That is a hint and stops nothing. A branch that was rebased with several commits is listed too, because its commits are new.

**An approval on GitHub does not count here yet.** Only the answer at the terminal does.

## See what became of the work
`wz review --outcomes` shows one line for each package that you decided about: your decision, how many attempts and repairs it took, how many findings the review confirmed, and how many tokens it used. `--json` shows everything, also which agent, model and skill each session had.

- **You set nothing up.** `wz` works the outcome out after each of your decisions, from the records that are there. No model takes part.
- **"unknown" means that nobody knows it.** So it is for work that `wz run` did not do. `wz` never puts a guess or a 0 there.
- **If you change accepted work later,** on the target branch, the line says so and names the files and the command for the difference. `wz` does not guess why you did it.
- **A package that waits for you is only listed.** Your silence counts neither as a yes nor as a no.

## Learn from the work
When a package went otherwise than planned, `wz` looks for the cause, so that the same mistake does not come back. After your decision it says if there is something to learn. Most packages teach nothing, and then it says nothing.

1. `wz review --lessons` lists the lessons: what to do differently, the proven cause, and where it does not apply. If a cause is not known yet, one short session looks for it. That uses the plan of your agent.
2. Give a lesson its form, the strongest one that fits: a check, a rule, a document, a skill or a pack. That is an ordinary package with a branch of its own. A new check stands in the profile, which is protected.
3. Commit it, then run `wz review --lesson <id> --proof check:<name>` in that branch. For another form name the file, for example `--proof rule:AGENTS.md`.
4. Have it reviewed, accept it and merge it as always. The next `wz review --lessons` shows the lesson as `active`.

- **A new check has to prove itself.** It must fail on the faulty state, pass on the repaired one, and stay quiet on up to 20 accepted commits whose files it would look at. The answer says how many there were. With none or few, it can still raise a false alarm later.
- **Of a rule, a document, a skill or a pack** `wz` only sees that the branch changes the file. Read yourself whether the lesson stands there.
- **No session gets the text of a lesson.** It works through its form alone.
- **If a failure is known from an earlier package,** `wz run` tells the session what the cause and the repair were then. It is marked as a guess, and the session has to prove it first. This stays inside one project.
- **`wz doctor` shows whether the project learns:** failures that came back although a lesson was active, packages that were right at once, repairs, returns by reason, and usage. Under 20 packages it says "too few cases" instead of a number.

**Not covered yet:** packages of an objective. You decide about their milestone, not about each of them, so they leave no lessons and no known failures.

## Secrets, known weaknesses and weakened tests
Every final check also looks at these three. You set nothing up.

- **Secrets:** `wz.secrets` looks through every new file and message of your commits. If it finds a key, exchange the key at its maker first. Then write the branch again without it: a later commit that only removes the key does not help, because the key stays in the history.
- **Known weaknesses:** `wz.weaknesses` runs if a list of dependencies changed. It fetches the published data at most once a day. Without network and with older data it does not run, and the commit is not ready.
- **Weakened tests:** a test that was deleted or switched off, or a limit that was loosened, needs a reason. `wz check` shows a key for each one. Take the change back, or say why: `wz check --reason <key> "<text>"`.

If a finding is old, or a text is no secret at all, you can [leave it for now](#leave-a-finding-for-now).

## Leave a finding for now
Old weaknesses should not stop work that has nothing to do with them. You name them in `.wizzed/known-findings.json` on the target branch, each with a reason and an end date. Only you decide about this list: a change that touches it is protected, and an entry has no effect in the change that brings it.

1. The failed scan, or `wz review` after a [security pass](#security-pass), prints entries that are ready to add. Copy the ones you want to leave.
2. Give each one an `id` and a `reason`, look at `until`, and bring the list to the target branch.
3. Run `wz check --final` again; for a finding of a security pass `wz review`. The commit can stay as it is.

The finding is still shown, as known. It blocks again if it gets worse, if the change brings it to one more place, or if the end date is over.

- **A known weakness of a dependency** counts as known only while the target branch has it too. A new one always blocks.
- **A text that is no secret:** the proposed entry says `"falseAlarm": true` and covers only this text in this file. It may be new.
- **A real key is never accepted while it works.** Exchange it first. For a key that stood in the file before, change the entry: take `falseAlarm` out and set `secretReplacedAt` to the day of the exchange.
- **A failed test cannot be left.**

The first list of an existing project can hold many entries. One decision about that change covers them all. The fields are in the [reference](reference/formats.md#known-findings-wizzedknown-findingsjson).

## Tests that prove something
The final check also asks whether your tests notice your change. None of these reports makes a commit less ready.

- **New tests on the old code:** `wz` runs new and changed tests on the code from before your change. They should fail there. If they pass, they do not show that the change works. For a refactoring that is right: say so with `wz check --reason <key> "<text>"`. Otherwise make the tests stricter.
- **Code without a test:** if tested code changed and no test did, one line names the files.
- **Missing kinds of proof:** every component should have a check with the purpose `behaves` and one with `safe`. The checks count only if their `when` matches a file of the component. The scans of `wz` do not count. If a component does not need one, say why under `checksLeftOut`.

The old code gets its own clean copy. There `wz` first runs the checks with the purpose `installs` or `builds` that stand before the test in the profile. So give the check that installs your tools the purpose `installs`, and put it first. With another purpose the tests fail on the old code only because the tools are missing, and `wz` cannot tell the difference.

**What it cannot see:** a test also fails on the old code if it calls a function that is not there yet, and one good test hides an empty one beside it.

## New parts from outside
`wz.intake` runs in the final check if a list of dependencies or a copied component changed. It compares every new version with the rules of the project: how old it is, its licence, install scripts, and whether somebody still cares for it. Parts that are archived, withdrawn or given up are always found. Two years without a change count only for parts that your project names itself; if the list does not tell who names a part, the finding says so.

Five more things are found, because they can be a sign of a stolen or false part:
- **The proof of origin is gone.** Earlier versions carried a proof of the registry that tells where they were built, and the new one has none. Seen for npm and PyPI. Wait, or ask its makers before you take it.
- **The name is almost that of a much used part,** such as `crossenv` and `cross-env`, and the project did not have it before. Seen for npm and PyPI. Look whether it is the part that you meant.
- **The proof of origin names another place of the code** than the version before. Look whether its makers moved. Seen for npm and PyPI.
- **The proof of origin is not genuine:** its signature does not hold, it is about another file, or another place signed it than the one it names. Seen for npm and PyPI. Do not take the part. If `wz` cannot judge a proof, for example because it stands in a log that is newer than your Wizzed, a note says so; update Wizzed.
- **The part is new altogether:** its first version is under 30 days old, and the project did not have it before. Seen for npm and PyPI. Wait, or make sure that you know who made it.

A part that is published as malicious is found by the scan `wz.weaknesses`. Take it out, and look what it did on the computers that installed it.

1. Write the rules into `.wizzed/intake.json` and bring them onto the target branch. The fields are in [formats](reference/formats.md#what-a-project-takes-in-wizzedintakejson). Without the file the check does not run, and `wz` says so.
2. Run `wz doctor`. It names package managers whose waiting time is missing, off or not possible.
3. Record copied code in `third-party.json`, with its source, version and licence.

**If something is found**, take the part out, replace it, or ask the owner of the project for an entry under `exceptions`. The log of the check has the entry ready. It must reach the target branch first, also for an urgent repair.

**Names leave the computer.** `wz` asks the public registry about each new part, and GitHub about old and copied ones. If the list names another registry, nobody is asked, and each new part needs an exception.

## Let the CI prove it too
The CI runs the same final check with a released copy of `wz`. If the two results differ, the CI counts, and `wz check --status` says so.

For GitHub:
1. Copy [wizzed.yml](../templates/ci/github/wizzed.yml) to `.github/workflows/` and the files of [tool/](../templates/ci/github/tool/) to `.wizzed/tool/`.
2. Put a release into the project's own releases, and its checksum beside the start scripts. [How to](operate.md#a-release-for-the-ci-of-a-project).
3. Let the profile name the command that tells the result: `"status": ["wz:runtime", ".wizzed/tool/ci-status.js", "{commit}"]` under `ci`. It needs the program `gh`, signed in.
4. Name your branches `wz/<package>`, so that the CI knows whose criteria count.

The workflow keeps the evidence and the output of the checks as an artifact. A weakened test is only a warning there, because the reason stays on your device.

If your CI starts an agent, `wz doctor` says whether a text from outside can reach it while it may write or sees a secret.

## See what uses a file
`wz check --impact src/db.ts` names the files and tests that use this file, also through other files. Ask before you change something that others need.

The profile must name an engine. Wizzed brings one for many languages:
```json
{ "impact": { "engine": "impact", "needs": [], "update": ["wz:impact"], "ask": ["wz:impact"], "timeoutSeconds": 600 } }
```
- **The answer is a help, not a proof.** It names the files it did not read and the kinds of use it cannot see, such as a name that is put together while the program runs. Search for other uses too.
- **"No user seen" is not "no user".** If the engine is missing or fails, there is no list at all, but a reason.
- **It changes no result.** `wz check --final` runs the same checks with it and without it.
- It brings its data up to date before every answer. In a large project that takes time, the first time most.

With an engine, `wz review` also asks by itself. It and its page name each protected file that uses a changed one, and the way between them. That can take a minute or more, and raises no class. Without an engine they say `not_run`. `wz run` does not ask: in a comparison the list did not help the building session ([0056](adr/0056-impact-in-packets.md)).

## Choose the agent for a step
`wz` has a first choice of model for each step. To change it, write a row under `agents` in the [device settings](reference/formats.md#device-settings-configjson):

```json
"agents": { "table": [{ "step": "build", "class": "ordinary", "agent": "claude", "model": "opus" }] }
```

A session of `wz run` does not see the credentials in your environment variables. What you forbid in the settings of the agent stays forbidden there, beside your [bans](#say-what-no-agent-may-do). Some things are forbidden to every session, whatever your settings say: reading files with keys and sign-ins (also those of the command line of GitHub and GitLab, of package managers and clouds, password stores and the profiles of browsers), changing the settings of the agent and the records of `wz`, and pushing with force.

`wz doctor --agents` shows what `wz` knows of each agent on this device: its version, whether it is signed in, which trial it passed, what it can do, its models and how much of the plan is used. An agent that has not passed a trial with Wizzed gets no session.

## Say what no agent may do
One file holds what is forbidden to every agent on this device: `bans.json` in `.wizzed` in your user profile. **Without your yes to it `wz` starts no session.** Checks, claims and the state go on working.

1. The installer writes a first proposal, made from what the settings of your agents forbid already. It accepts nothing.
2. Type `wz profile --bans` in a terminal. It shows each ban, what each agent makes of it, and which rules of an agent do not fit into the file. Those go on holding in the settings of that agent.
3. Answer with yes or no. After a no the file stays, so that you can change it and look again.

To change it later, edit the file, raise `version` by one and type the command again. It names what is new and what is **no longer forbidden**. The new version holds from the next session on.

```json
{ "schemaVersion": 1, "version": 2, "bans": [
  { "id": "no-force-push", "kind": "command", "words": ["git", "push", "--force"], "why": "It overwrites the work of others" },
  { "id": "no-key-files", "kind": "read", "paths": ["**/*.pem", "~/.ssh/**"], "why": "Secrets" } ] }
```

- The bans hold for subagents too. Every session is also forbidden to change the file or your yes, with the same limit as every ban, see below.
- If an agent cannot keep to one of them, it gets no session, and the message says why. Word the ban in another way, or let another agent do the step.
- `wz` changes no setting of an agent. A session that you start by hand keeps only to those settings; `wz doctor` names what differs, and the tool servers (MCP) that such a session can use. It does not see the connections of your account and of plugins.
- **It does not replace isolation.** A ban on a command looks at its text, so the same thing in another form can pass. A ban on reading holds for the tools of the agent and for commands that it recognises, not for a program that opens the file itself.

## Isolate the sessions
A session that starts without you works in a place of its own: a small virtual machine with an empty home folder and a copy of the project. From there it reaches neither your files nor an address that is not named. **Without a proven isolation nothing starts by itself;** `wz run` with `--watch` works as before, on your device and without an isolation.

**Prepare the device once.** The first isolation is Docker Sandboxes, for Claude Code:
1. Install Docker Sandboxes, and sign in with `sbx login`.
2. Sign the agent in there, so that its sign-in stands in the store of Docker Sandboxes.
3. Run `sbx settings set browser.enabled false`. Otherwise a program inside could open any page in your browser, and the proof fails.
4. Run `wz doctor --isolation`. It opens the isolation three times, tries to get out, and says "proven" or names each way out.

`wz doctor` shows the last result, and what each allowed address leaves open. After an update of Docker Sandboxes the old result no longer counts.

**How it is proven.** Before every start `wz` plants markers at each place that holds sign-ins, in your home folder and in a second folder that stands for another project. A program inside looks for them, and for a way past the filter of the network. One that gets through means: no start.

**What can be reached.** Each purpose has its own list:

| Purpose | Usual addresses |
|---|---|
| A session of Claude Code | `api.anthropic.com`, `claude.ai`, `platform.claude.com` |
| An installation | `registry.npmjs.org` |
| A check | None |

A project can name more, in its profile. That is a protected change:
```json
{ "addresses": { "check": ["test.example.com:443"] } }
```
A refused attempt stands in the journal with its reason. After five at one address the session is stopped. A program often looks a name up twice for one attempt, and each look counts.

**How the work comes out.** The session commits inside, and `wz` takes the commits and the files into the worktree. There is no shared folder and no push from inside.

**What it does not do:** an allowed address stays a way out. What a session sends to its model, or to an address that you add, nobody filters. Checks, installations and engines do not run there by themselves yet.

### The workplace of a project
An isolated session has only the tools that Docker Sandboxes brings. Name a container file in the profile if your project needs others:
```json
{ "workplace": "workplace/Dockerfile" }
```
- Each base image is named by checksum: `FROM node:24-bookworm-slim@sha256:…`. Name tools by version.
- The base is Debian, Ubuntu or another system with glibc, because the program of the agent runs in it. `wz` puts that program in by itself; your file does not name it.
- The image needs `git`, `curl`, `python3`, `/bin/bash` and a user `agent` with the number 1000 and the home folder `/home/agent`. End with `USER agent`.
- Copy files by name. `COPY .`, an address without a checksum, and a secret are refused.
- The file counts as it is on the target branch. It and what it copies are protected.

`wz` builds it with Docker when it is first needed, and again only after a change of these files or an update of Docker Sandboxes. `wz doctor --isolation` also asks the tools of `needs` for their versions in it.

## Say how much of your plan wz may use
Before each session `wz` reads how much of your plan is used, and reserves a part. No session starts if that would lead beyond 90 % of the 5-hour window or 95 % of the weekly one. While a session runs, `wz` looks again every five minutes; at a limit it saves the work and ends the session. The next run goes on from there.

These limits hold for every session, also for one that you start. For sessions that start by themselves, without you, there is less. Write a `budget` into the [device settings](reference/formats.md#device-settings-configjson):

```json
"budget": { "weeklySharePercent": 80, "ownerSharePercent": 20 }
```

- **`weeklySharePercent`:** how much of a weekly window the sessions of `wz` may use together before none starts by itself any more. Without this number none does.
- **`ownerSharePercent`:** so much of the weekly window stays free for you. Here nothing starts by itself any more at 80 %, whoever used it.

What is left is for what you start yourself, such as `wz run <package> --watch`. That counts for the share too.

**Name the core focus of the week.** Only the sessions of this one project start by themselves. Without a name none do. Type it in a terminal, in the folder of the project or with a name that stands under `projects` in the device settings:

```
wz profile --budget --focus my-project
```

It stays the focus until you name another one. A session that runs already is not ended by that. Sessions of every other project start only when you start them.

**Go on until the limit is consumed.** For one project you can lift the budget until the end of the week of your plan:

```
wz profile --budget --until-consumed my-project
```

- Its sessions then go on by themselves up to the fixed limits, 90 % of the 5-hour window and 95 % of the week. Nothing stays free for you.
- It also works for a project that is not the focus.
- It ends by itself at the weekly reset, and counts only for the agent that builds by the first choice on this device. The question names both.
- `--withdraw until-consumed` takes it back at once, and `--withdraw focus` takes back the focus.

`wz profile --budget` shows what holds now. `wz run` and `wz doctor --agents` show it beside the limits. A session can change none of it. Each device has its own focus and its own word.

**All use counts.** The numbers come from the maker of the agent and hold what you and other programs used. What others use while a session of `wz` runs also counts for its share, because nobody can tell the two apart. `wz run` shows every limit before it asks you.

**It can end a little above a limit,** by what is used within five minutes.

## Build a package while you watch
`wz run` lets an agent build one package, and proves the result itself. You start it and stay beside it.

1. The package needs its file, `.wizzed/packages/<id>.json`, on the target branch. Name under `touches` which files may change, and under `acceptance` which check proves what.
2. Look first: `wz run p-012 --dry` shows the branch, the model, the next step and with `--json` everything that the session would be told about this package. The text of [`skills/build`](../skills/build/SKILL.md) follows it, the same for every package: how to build. It starts nothing.
3. Start it in a terminal: `wz run p-012 --watch`. It shows the same and the usage of your plan, and asks. Only `y` or `yes` starts it.
4. Wait. The session works in a worktree of its own and commits there. Then `wz` looks at what was left, pushes the branch, runs the final check and has the commit reviewed by another session.
5. If something fails, `wz` answers it by itself, within the limits below.
6. If it is finished, you see the page for your [decision](#decide-about-a-change). `wz` never merges.
7. If it stopped, it says why. Start the same command again: it goes on from the last commit. If only the final check or the review is missing, no session builds.

**A new worktree has no libraries,** because Git does not hold them. Name in the profile what installs them, and the first step of a session is work:
```json
{ "prepare": [ { "run": ["npm", "ci"], "cwd": ".", "needs": ["node"], "timeoutSeconds": 600 } ] }
```
- `wz` runs these commands once in each new worktree, before a session starts there. `wz claim` does so too where it makes a worktree.
- If one fails or takes too long, no session starts, and you see the end of its output. Repair the cause and start again.
- The commands count from the target branch. A branch that changes them still gets the old ones.
- They do not see the credentials in your environment variables, and `wz` copies no secret and no ignored file, such as `.env`, into the folder. If a command needs one, the project needs a way without it.
- Use a command that installs exactly what the lists name. Changed files of the commit are put back.

**What happens when something fails**

| What failed | What `wz` does | How often |
|---|---|---|
| Network, service, or the limit of your plan | Waits 1, 2, 4, 8, 16 and 32 minutes, then goes on | 6 waits in a run. They do not count as an attempt |
| A session crashed or printed nothing for 10 minutes | Another session goes on from the last commit | 2 |
| The final check failed, or the review found something serious | A repair session gets exactly what failed | 2 |
| The same failure came twice, or both repairs did not help | A diagnose session looks for the cause in a copy that is thrown away. It has to name a command that it ran and a line that this command printed; otherwise it is refused. Then one more session builds | 1 |
| The package cannot work as it is, or only you can decide something | Stops and shows it | – |
| Something severe: a session had more rights than it was given or pushed by itself, or evidence was changed | Stops the whole project | Until you start it again with `wz run --restart` |

A used-up [budget](#say-how-much-of-your-plan-wz-may-use) is no failure: the run stops and says when it can go on.

When these limits are used up, the package stops, also for the next run. A changed file of the package, or a return with `wz review --decide return`, begins the count again.

**Stop it at any time,** in one of three ways: `Ctrl+C`; `wz run --stop` in another terminal; or a file named `stop` in the folder `.wizzed` of your user profile, which stops every project and lets no run start until you remove it. The session ends with all its programs, its work is saved, and the next run goes on from there.

**A session that was cut off in its step is gone on with,** by a limit, a crash, a stop, or because `wz` itself ended. If the agent can, the next session has the conversation of the old one. If not, it is a new session that can read that conversation in a fixed size. In both ways `wz` first compares everything with what is really there, and the bans that count now hold. `wz` does not take up the old conversation of a session that was full, took too long or fell silent.

**Say something to a session that works,** in another terminal: `wz run --tell p-012 "Use the short names"`. `wz` says in which way it arrives, because that depends on the agent: in the turn that runs, by a stop after which the session goes on, or with the next session. It arrives once, also if you send it twice, and it is not lost if the session ends before it. If it comes during the final check or the review, one more session takes it up. It gives no further right, path or limit, and changes no criterion. Only you can do this, at a terminal; a session cannot.

**These also stop a run:** a new dependency or a change of `wizzed.json` that the package does not name by its file name under `touches`, a file about which a fact in the profile is still `unknown`, a check that cannot run, and a check that fails on the target branch too. Repair the target branch first in that case.

**If the package itself is wrong,** because it contradicts a decision or a rule of the project, the session should build nothing. It leaves a commit with a line `Deviation:` that says what contradicts what, and what it proposes. The handoff shows this line. Correct the package, then start again. If only you can decide something, such as an account or money, the line begins with `Needs the owner`, a reason and its fact.

**The session cannot push,** and `wz` does not push either if it changed files outside the package, rewrote old commits, led Git to another address or committed a secret.

**What is not committed is saved, too.** Every five minutes, and before a session ends, `wz` keeps the files of its worktree as a checkpoint: a commit under `refs/wizzed/` that touches no branch, no index and no file. It is never pushed and proves nothing. If the worktree is lost, the next run brings these files back; if the worktree holds other files, `wz` only names the checkpoint, with the command that compares them.

**When the context of a session is full,** that is no failure. At 70 %, or if the agent announces that it shortens its conversation, `wz` lets the present command end, saves, ends the session, commits what passes the fast checks, and starts a new session that is told what is proven, what is open and what already failed. After three such changes the package counts as too large: split it. If the agent does not say how full its context is, a warning says so, and only the time limit counts.

**That is no lock.** The session runs programs with your rights and could get around it. So watch, and use it only for projects you know.

**A session may take 90 minutes.** Then it ends with all its programs, what it changed inside the package becomes a commit, and the run stops.

**Limit for now:** a test that was weakened stops the run, because the session cannot give the reason. You can: in its worktree hold the package yourself, give the reason with `wz check --reason`, and run `wz check --final`.

## Packs and levels
A pack is what `wz` and an agent should know about a technology, a product, an industry or a practice: a skill with a file [`pack.json`](reference/formats.md#a-pack-packjson). Wizzed brings one, [`interface`](#the-interface-pack). Write your own in `.agents/skills/<pack>/`; one of your project with the same name counts instead of ours.

1. Name the pack under `packs` of a component in the profile. From then on its checks run there, and its rules can raise the class of a change. It cannot switch off anything that you have.
2. Say under `traits` what the component is, in your own words, or `[]`. A pack can be standard for a trait. If you do without it, give the reason under `packsLeftOut`.
3. `wz profile --check` finds faults in a pack that you are writing. It counts as soon as it is on the target branch.
4. `wz profile --gaps` names what is missing: packs, answers, versions that no longer fit, and tools. It also shows how far each component can be trusted:

| Level | Means |
|---|---|
| 0 | Unknown. An agent researches and proposes |
| 1 | Researched. An agent builds, and you approve the design and each package |
| 2 | Demonstrated. For approved packages without somebody watching, up to a reviewed branch |
| 3 | Proven. You may consider giving it more |

Only you raise a level: `wz profile --level 2 --pack <pack> --reason "<what proves it>"`, at a terminal. It falls by itself when the project moves to a version for which the pack was not made. The levels are shown so far; nothing runs without you because of them.

### The interface pack
`interface` is for what people see and operate in a browser. Name it under `packs` of the component, and put a file [`interface.json`](reference/formats.md#what-the-interface-pack-reads-interfacejson) into the folder of that component:

```json
{ "schemaVersion": 1, "runsIn": "browser", "design": "DESIGN.md", "site": { "run": ["node", "server.js", "{port}"] },
  "pages": ["/en/", "/ar/"], "texts": { "en": "texts/en.json", "ar": "texts/ar.json" } }
```

| Check | Stage | Finds |
|---|---|---|
| `design-file` | fast | Broken references, weak contrast and missing parts of the design file, no component library named, a second library in the project |
| `translations` | fast | Texts that are missing, empty, left in the original, or have lost a value |
| `accessibility` | full | Faults against WCAG 2.2 that a program can see, on a wide and a narrow screen; what no keyboard reaches or leaves; a focus that cannot be seen; pages wider than 320 pixels |
| `design-used` | full | Colours, fonts, sizes, corners and distances on the page that the design file does not name; motion in spite of "reduced motion" |
| `directions` | full | In a right-to-left language: what is not mirrored, stands in the wrong order inside a line, or was not translated. In every language: text that is cut off |

**It proves no conformance.** Programs find only a part of the faults of accessibility, and each run says so. Lines that begin with `note: a person has to look` are for a person.

**What it does not look at:** states that no address opens, such as an open menu; how something looks while the pointer is on it; drawings, gradients and styles from another address; arrows that should turn round. A component outside the browser says `"runsIn": "other"`, and `wz check` then names the three checks with pages as `not_run`.

### The data pack
`data` is for a component with a database. Put a [`data.json`](reference/formats.md#what-the-data-pack-reads-datajson) into its folder:

```json
{ "schemaVersion": 1, "database": { "kind": "sqlite" }, "changes": ["db/changes/**"], "change": ["node", "db/change.js"],
  "fill": ["node", "db/fill.js"], "works": ["node", "db/works.js"], "back": ["node", "db/back.js"], "rows": { "orders": 50000 } }
```

If a change touches one of these files, the check `rehearsal` (stage full) tries it on a copy: the version before builds the database and fills it, the new one changes it, the version before works with the result, and then it goes the way back. It finds lost rows and values, a lock that lasts too long, a missing or wrong way back, and a version before that no longer works. PostgreSQL needs Docker with Linux containers; without it the check is `not_run`. The real database is never touched.

### The API pack
`api` is for a component whose interface other programs use. Put an [`api.json`](reference/formats.md#what-the-api-pack-reads-apijson) into its folder:

```json
{ "schemaVersion": 1, "description": "openapi.json", "users": [{ "name": "the shop of a partner", "uses": ["GET /api/orders"] }],
  "service": { "run": ["node", "server.js", "{port}"] } }
```

| Check | Stage | Finds |
|---|---|---|
| `description` | fast | A change of the description that breaks somebody, and which of the named users |
| `service` | full | Answers of the running service that differ from its description: another status, type, header or field, or an error of the service |

`service` sends many invented requests to the service, also those that write or delete. So let `run` start it with data for tests. A service that refuses every request, for example for want of a sign-in, does not pass: the check says that nothing was compared.

A break also makes the change `protected`, and the reason names the users. An exception in `api.json` lets the check pass and leaves the class.

### The security pack
`security` is standard for a component with one of the traits `sign-in`, `personal-data`, `payments`, `public-access` or `public-website`. If you do without it, the reason stands on the page of every change and of every milestone.

| Check | Stage | Finds |
|---|---|---|
| `code` | full | Weaknesses in the component's own code, such as text of a request that becomes part of a database command, a command line, a page or a path |
| `level` | fast | How the component stands against the level of [OWASP ASVS](https://github.com/OWASP/ASVS) that you chose: proven, not applicable, open |
| `running` | full | What the running product shows to everybody, and, if you allow it, what two accounts and an attacker reach in its test copy |

With sign-in, personal data or payments you choose a level, 1, 2 or 3, in [`security.json`](reference/formats.md#what-the-security-pack-reads-securityjson). A component that is only public needs no such file, and nobody asks you:

```json
{ "schemaVersion": 1, "level": 1, "requirements": [{ "id": "v5.0.0-1.2.5", "state": "proven", "proof": "test/commands.test.js" }],
  "exceptions": [{ "check": "code", "finding": "server.js wz-js-path", "reason": "The name comes from our own list" }] }
```

**No fault found does not mean safe.** The search knows patterns in one file at a time. Steps in the wrong order are not looked at, and who may see whose data only by the attacks below. Comments in the code do not silence it. Files without rules, such as Vue or Dart, are named.

#### The running product
**Step 1 only observes.** It asks for pages as any visitor can and looks at headers, cookies, files that nobody may read, error pages and answers to foreign pages. It takes the way to start from `running` in `security.json`, otherwise from `seo.json` or `interface.json`. Without any of them it says that nobody looked, and passes.

**Step 2 attacks,** and only the copy that `wz` starts itself on a free port. It does so once you describe your test accounts:

```json
{ "schemaVersion": 1, "level": 1,
  "running": { "site": { "run": ["node", "server.js", "{port}"] }, "pages": ["/", "/sign-in"] },
  "attacks": {
    "signIn": { "request": "POST /sign-in", "send": { "name": "{account}", "password": "{password}" } },
    "signOut": "POST /sign-out", "accounts": ["anna", "ben", "admin"],
    "own": [{ "request": "GET /orders/1", "account": "anna" }, { "request": "POST /orders/1/cancel", "account": "anna" }],
    "only": [{ "request": "GET /admin/", "accounts": ["admin"] }],
    "inputs": ["GET /search?q={input}"] } }
```

1. **Let the product create these accounts** when it starts with the variable `WZ_TEST_PASSWORD`, with that password. It is a new one each time and stands in no file. The data has to be invented.
2. **Allow it first, in a change of its own:** a [`target.json`](reference/formats.md#the-permission-for-a-running-product-targetjson) beside it. That change is `protected`, and the permission counts only once it is on the target branch. Without it the check refuses with 3.
   ```json
   { "schemaVersion": 1, "target": ".", "owner": "Example Ltd", "whyAllowed": "own product",
     "actions": ["observe", "attack-test"], "environment": "test copy", "approvedBy": "owner" }
   ```
3. **Then bring `attacks`.** The requests under `own` and `only` are also sent by everybody who may not. Each refusal counts only if the right account gets through.

The attacks write and spoil accounts, so the copy must not be connected to real data, to payment or to real mail. An address on the internet is only observed, and that needs a `target.json` with `observe` too.

**What nobody tests here:** steps in the wrong order, chains of several weaknesses, load, and the computer and network around the product. Each report says so, and which step ran.

### The SEO pack
`seo` is standard for a component with the trait `public-website` or `closed-website`. Put a [`seo.json`](reference/formats.md#what-the-seo-pack-reads-seojson) into its folder:

```json
{ "schemaVersion": 1, "site": { "run": ["node", "server.js", "{port}"] }, "address": "https://www.example.com", "pages": ["/en/", "/ar/"],
  "closed": { "pages": ["/desk/"], "signIn": "/sign-in" }, "copy": { "site": { "run": ["node", "server.js", "{port}", "test"] } } }
```

| Check | Stage | Finds |
|---|---|---|
| `found` | full | Public pages that do not answer, are closed to search by mistake, lack an own title, description, canonical address or valid structured data, or bring their text only by a script; a robots file and a sitemap that disagree; language versions that do not point to each other |
| `hidden` | full | Closed pages and copies for tests that are open without a sign-in, also where only the robots file or `noindex` closes them; closed pages in the sitemap |

**It promises no place in the results,** gives no score and does not measure loading speed. It asks only the site that starts on your computer, and it ends after 300 pages. A public page that need not be found, such as a cart, gets an exception with a reason.

**Findings.** What an agent found out can lie in `.wizzed/findings/`, in the form of a [finding](reference/formats.md#a-finding-wizzedfindingsidjson). `wz check` refuses one that says "confirmed" and shows nothing for it.

## Agree on a larger piece of work
`wz` builds the packages of such a piece of work one after the other while you watch. At the end of each milestone a session that built nothing uses the product, and you decide on a page.

1. Write the contract into `.wizzed/objectives/<id>/contract.json`: the request in your own words, the outcome, how each point is proven, and the mandate. The mandate says which files the work may touch, up to which class, and until when. The fields are in [formats](reference/formats.md#an-objective-contract-wizzedobjectivesidcontractjson).
2. Write your goals into `.wizzed/goals.json` if you want to see which work serves none of them. This is only listed and blocks nothing.
3. Put the plan with its packages into `plan.json` beside the contract. The branch `wz/obj/<id>` belongs to `wz`, which starts it and stores every later plan there. Do not make it yourself: `wz` does not touch a branch that it did not make.
4. Run `wz objective --check <id>`. It names every fault, such as packages that need each other in a circle, a point of the contract that nobody works on, or files outside the mandate.
5. `wz objective --status` shows what counts as approved, and why something does not. Once `wz` has started the branch of an objective, it also shows which packages are in it, which were taken out and why, and commits that did not come from `wz`. How much is finished is worked out each time and never typed in.
6. `wz next` names the next step, what else can start, and why the rest waits.
7. `wz run --objective <id> --watch` does the work. It shows the mandate and what comes next, and asks once. Then each package is built, checked, reviewed and merged into `wz/obj/<id>`, never into your target branch. If a package fails together with the others, it is taken out, its cause is found, and it is repaired. If a package needs you, it stops alone and the others go on. If the plan does not fit to reality, a session corrects it inside the mandate, and the plan keeps the reason. Stop it as you stop every run; the next start goes on from there.
8. When all packages of a milestone are in, `wz` takes the last look: all checks on one commit, the documentation of the changed components, all [user journeys](reference/formats.md#user-journeys-journeysjson) of the whole product, your hidden checks if there are any, and a session that knows only the contract and uses the product. After it two more sessions use the product: one as a user who knows only what they want, on the new and changed journeys, and one that follows the new and changed documents word for word. At the last milestone they take all journeys and all documents. What is wrong becomes a package, is repaired, and `wz` looks again. What is only a matter of taste stands on the page for you. A milestone without a fault is offered to you on the branch `wz/milestone/<id>-<milestone>`, which never moves afterwards.
9. `wz objective --page <id>` shows it. Read the warnings first; those with `!` need a look. Then answer at your terminal:
   - `wz objective --decide <id> accept`. If an item is not proven, say with `--reason` why you accept it all the same. If something protected changed, name with `--reviewer` the qualified person who looked at it. That is also so if only the plan changed, for example by a repair, because its file is protected.
   - `wz objective --decide <id> return --reason "incomplete: the date is missing"`. The next run makes a package of your words and offers the result again.
   - `wz objective --decide <id> reject --reason "..."`. The objective rests.

   Accepting does not merge. Merge the branch of the milestone yourself; `wz state` then shows whether exactly this arrived.
10. `wz objective --cards` shows the questions that only you can answer: a step outside the mandate, a new part from elsewhere, an account, or a goal that no plan reaches. Each says what every answer does and what waits for it. Nothing happens until you answer: `wz objective --answer <card> <option> --reason "<your words>"`. Then start step 7 again.
11. `wz objective --assumptions <id>` shows what the sessions took as given because nobody said it, and how each one is changed. The page of a milestone begins with the five that you would most likely change. If one is wrong, say what is right: `wz objective --wrong <id> <assumption> --reason "Prices are in dollars"`. The next run changes what rested on it. If the milestone waits for you already, return it too.
12. `wz objective --trace <id>` follows each point of the contract to the packages, commits, checks and reviews that prove it, and each commit back. What cannot be followed stands under the gaps, and on the page of the milestone.

**When the work leaves what was agreed,** it is written down. A package that departs from the contract, a decision, an interface contract or its own goal says so with its reason and its effect. Inside the mandate that is enough. Outside it, and always for the contract, a card asks you, and the package is not merged before your yes. The page of the milestone lists every such step and who allowed it.

**When the work grows,** you hear of it. After each merge `wz` compares it with the contract and the first plan: packages that serve no point of the contract, new parts, components and entry points that no design names, and the size. More than a third above the first plan becomes a card. It stops nothing by itself; your answer "stop here" does.

**When two decisions contradict each other,** because two records name the same topic and the same files, work on these files waits, and a card asks which one holds. Everything else goes on.

**When something is missing,** the work does not stop. A session looks for the answer, then takes the most usual choice that is easy to change, and records it with its way back. What cannot be undone, such as a message to customers or a payment, is built up to that line. A marked stand-in holds the place, a card asks you, and everything else goes on. No milestone is offered or accepted while a stand-in is left. You are asked for six reasons only: a requirement, money, an account, a publication, something that cannot be undone, or something outside the mandate.

**Hidden checks** show whether the work does what you meant, or only what the visible checks ask. Write them into `~/.wizzed/records/hidden/<id>/checks.json`, before the work begins and without an agent that will build it. The fields are in [formats](reference/formats.md#hidden-checks-wizzedrecordshiddenobjectivechecksjson). If one fails, the building session learns only which item is not met. The page shows for each item how many of them passed, and leaves out the words of the accept session, because they could tell what the checks do.

**What a yes to a card means:** exactly the step that it shows, once. The mandate stays as it is. If you answer the same kind of question three times in the same way, `wz` says so, and you may want to change the mandate.

**What the mandate limits:** the number of packages, how often the plan is corrected, parts from elsewhere, the files, the class and the date are kept. The share of the weekly limit is looked at before each package begins, over the last seven days, so the last package can go above it. Money is not kept, because no agent tells what a session cost; `wz` says so before it asks.

**When a contract counts:** it is on the target branch with `approved: true`, and there is a decision record in which the owner accepted exactly this text. If one word of it changes afterwards, it needs a new yes. The page on which the owner decides comes with a later version. The other way is a [commission](#give-one-yes-to-a-whole-product): then the contract that `wz` made from it counts without a further yes.

**A package of the plan needs no yes of its own** if the contract counts and the package lies inside the mandate. A package that stands alone needs `approved: true` in its own file on the target branch.

**Two components that rely on each other** can write down their interface in `contracts/<name>.json`, with a test for each side. `wz objective --check` says if one side has no test, or if its check would not run when the interface changes.

## Give one yes to a whole product
With a commission you say yes once: to the goal, the limits and the people who judge. `wz` then makes the contracts and accepts finished milestones inside these limits. Without one everything stays as described above.

1. Write `.wizzed/commission.json`: the goal in your own words, what must not happen, the budget, the last day, the places, the accounts and who judges. The fields are in [formats](reference/formats.md#a-commission-wizzedcommissionjson). Name the store where a key lies, never the key.
2. `wz commission --check` names in one list what is missing. Nothing starts before that list is empty.
3. Bring the file to the target branch. Read `wz commission --page`; it also says what stays yours. Then sign at your terminal: `wz commission --decide accept`.
4. `wz commission --contract <draft>` makes a contract from a draft with the ID, title, outcome and points of acceptance. It lies on the branch `wz/commission/<id>`. Merge it, and it counts. A draft that asks for more than the commission allows is refused, with each reason.
5. `wz run --objective <id> --watch` works as before. A finished milestone is accepted without you if its page would advise you to accept it: no warning with `!` and nothing unproven. Otherwise it waits for you. The page is kept either way, and points that only a person can judge are named as not judged yet. You still merge, and you can still return a milestone that `wz` accepted.
6. `wz commission --status` shows every step that `wz` took, and how much of the limits is left.

**To end or lower it,** make a number smaller on the target branch, or use `wz commission --decide return --reason "other: <your words>"`. Both hold from the next step on. More money, more time or another goal needs a new signature.

**The product plan too:** at the end of `wz plan --draft` it is accepted if both looks at it found nothing and its page would advise you to accept it. You still merge its branch. With `showPlanFirst` it waits for you.

**What this version does not do yet:** merge, release, or work while nobody watches. These wait for you.

## Say what changes, and keep one description
For a change of behaviour that is more than a few words, write down first what changes. A small change of text needs none of this.

1. Write a Markdown file, for example `docs/changes/loans.md`, with what is **added**, **changed** and **removed**, by area. Each sentence says where it comes from: stated, agreed, implied, proposed or open. The form is in [formats](reference/formats.md#the-specification-of-a-change).
2. Name the file as `source` of the package, and let `touches` of the package allow `docs/behaviour/**`.
3. Run `wz objective --check <package>`, or with the name of the objective. It names sentences and numbers without a source, and words that do not fit to what the description says now.
4. The branch that makes the change also brings `docs/behaviour/<area>.md` up to date, in the same words. The final check compares both (`wz.behaviour`), so the description becomes true with the merge and not later.

After the merge the file of the change is history. What the product does now stands in the description only, and each new session is told where. If your project keeps it elsewhere, name the folder under `behaviour` in the profile.

**What it must be especially good at.** A product plan, and a contract for a new component, names at most three qualities, each with a number or a proof, and one that may be weaker. A record that compares options says for each which quality it helps or harms. `wz objective --check` reports a choice that harms a named quality without a reason. Whether these are the right qualities, only you can say.

## Decide how it is built
For something new, and for a choice that is costly to take back. A small change needs none of this. The skill `design` leads an agent through it.

1. Write a record, for example `docs/decisions/pictures.md`: at least two options, one of them the simplest, which one is chosen, how hard it is to take back, and how the decision is kept. The form is in [formats](reference/formats.md#a-design-the-record-of-a-decision).
2. Say under **Brings** which delicate things the design adds, such as uploads, payments or messages of other systems. Each of them asks for answers: who could misuse it, which attempts are refused, what happens if it fails or comes twice. Each answer becomes a criterion of the package, or a risk in your words.
3. If the project has a sensitive fact in its profile, bring `THREAT-MODEL.md` up to date in the same change. The security pass reads the one on the target branch.
4. Run `wz objective --check`. It names what is missing. Whether the answers are good, a reviewer and you judge.

**A decision that a command can keep** names its check: `Kept by: check:<id>`. Put the file with the rule under `classes.protected`, and let its message say what is right. For a rule about the form of the code Wizzed brings [ast-grep](https://ast-grep.github.io/guide/rule-config.html), which reads many languages: write the rule into a file and call it with `"run": ["wz:decision-rules", "rules/page.yml"]`. Every place it finds fails the check, and no comment in the code switches it off. If only a reader can see it, write `by review only, because …` with the files, and each review of these files gets the decision.

## Score the answers of a model
If a product shows answers of an AI model, or acts on them, a fixed set of questions shows whether they are right.

1. Write the questions into a file, for example `examples/assistant.json`: right answers with their source, questions that must be refused, questions that the material does not answer, and material that this person may not see. The fields are in [formats](reference/formats.md#scored-examples).
2. Add a check with the purpose `model quality` to the profile: `"run": ["wz:scored-examples", "examples/assistant.json"]`. Protect the file, because it also holds the pass mark.
3. Your program gets `{ "question": "…", "role": "…" }` on its standard input and prints `{ "answer": "…", "sources": ["…"] }`.

Each question is asked several times, and the result shows the lowest, middle and highest score of each kind. The lowest one has to reach the pass mark. One forbidden answer in any run fails the check. Without a judge only words and sources are compared, and `wz` sends nothing. Then a wrong answer that holds the right words passes: name what must not come out under `never`.

**For answers in free wording let a model judge.** Name under `judge` a command of yours that sends its input to a model and prints the reply, and under `means` what the right answer says. In a trial with 48 such answers a judge was right about all of them, and the comparison of words about 27 ([numbers](adr/0036-design.md)). Each answer then costs one more call at each run, and goes to the maker of that model together with `means`. If the judge gives no clear verdict, the check fails. Sources and forbidden words are still compared by code. What your own programs send, and what that costs, is up to them.

## Plan a whole product
The plan of a product is plain Markdown with a few fixed tables: a scope and a specification for each phase. The plan lies in `docs/plan/`, or where `productPlan` in the profile says.

**Let sessions write it:**
1. Put what you have said and written into files: conversations, notes, documents, as text or Markdown. Then `wz plan --draft <files or folder>`. The files stay on your device; only their names and what the plan took from them go into the repository. Hidden folders are left out. Text that a session reads goes to the maker of the agent, as in every session.
2. If the wish is only one objective or one small task, `wz` says so and writes no plan. With `--whole` it writes one all the same.
3. At most ten questions come back, each with a recommendation. Write your answers into a file in your own words, then `wz plan --draft --answers <file>`. What you do not answer stays open as your decision.
4. Sessions write the architecture and each phase. Code checks the plan, another session compares it with your sources, and two more say what they would build from the first phase. This takes at least ten sessions of your agent's plan. After an interruption or a limit the same command, `wz plan --draft`, goes on with the next step.
5. `wz plan --page` shows on one page what you have to know. Answer at a terminal: `wz plan --decide accept`, or `return` or `reject` with `--reason "<reason>: <your words>"`. After a return, `wz plan --draft` works your words in.
6. The draft lies on the branch `wz/plan-draft`. Merge it after your yes; then the plan counts.

**Or write it yourself:** start from the texts in `templates/product-plan/`; for one or two phases take those in `small/`. Sort the packages with `wz plan --order`, write the index with `wz plan --index`, and look for faults with `wz plan --check`. The page and the answer are the same, and the page says that nobody else has looked at the plan.

**Later:**
1. After that, a changed requirement, test or limit of a phase must stand under "Proposed changes" with what, why and effect.
2. Before a later phase starts: `wz plan --understand <phase>`. Three sessions look for places that builders could understand differently. In a plan with your yes each correction is a proposed change.
3. `wz plan --status` shows what is proven and which packages can start now. Nobody types that in: it comes from the contracts, the evidence and the owner's decisions.

A plan that exists already is taken over with `wz plan --adopt <path>`. It keeps its IDs and its words.

## Hold an exam about a whole product
An exam says whether a reasonable client would accept a product that was built from a brief. Its marks and its tests are fixed before anybody builds. Hold it yourself, in a terminal: a session that `wz` started is refused.

**Before the build**
1. Write the brief in the client's words, and beside it a small file about the exam, for example `exam.json`. Both lie outside of every repository, so that no session that builds finds them there:

   ```json
   { "schemaVersion": 1, "project": "my-shop", "step": "D1", "brief": "brief.md", "author": "A client" }
   ```

   `trouble` can name what you will do to the work on the way, such as "the network is gone for an hour". The [format](reference/formats.md#an-exam-examjson) has the other fields.
2. `wz release --exam first --prepare exam.json`. A new session gets the brief and nothing else, and writes the hidden tests. They lie in `~/.wizzed/records/exams/`. **Do not open them if you will build or help.**
3. `wz release --exam first --start`. From now on no mark changes. Then let the product be built.

**After the delivery**, in the folder of the product:
1. `wz release --exam first --run --commit <commit>`, with `--address` if the product runs somewhere. First `wz` looks for the hidden tests in its records, in the folder of the product and in everything that Git holds. If they were seen, the exam is void. If not, they run, once.
2. `wz release --exam first --measured measured.json` records what `wz` cannot see itself, each value with its source. A value never changes. That there was no severe fault can only be said after 14 days.
3. `wz release --exam first --judge "<name>"` shows somebody from outside the brief, the product and its handover. They answer with `--accepts yes` or `no` and `--reason`. Who planned, built, reviewed or decided something in this product is refused. If you allow a second maker for the project (`secondVendor` in the device settings), `--second-maker` asks an agent of that maker instead.

`wz release --exam` shows how it stands. One line that does not hold fails the exam, and one without a value keeps it open. A failed and a void exam stay in the record. Another try needs a new brief and another name, because the old tests are known now.

## Find out where a project stands
`wz state` shows what is finished, how that is known, and where reports and reality differ. A difference has a key in square brackets. Answer it with the key:

| Answer | Meaning |
|---|---|
| `adopt` | It becomes part of a package and is checked like everything else |
| `set-aside` | It is kept on a branch of its own |
| `repair` | It will be repaired |
| `owner` | It waits for the owner |

An answer is only written down. `wz` itself moves, repairs and deletes nothing. If checks passed for an older state, `wz state --verify` runs them again.

### Look over all projects
`wz state --all` shows every project of this device at once, from any folder: what waits for you with the command that shows it, the packages in work and the agent that holds each, warnings, the newest sessions, and the limits of your plan. Behind each fact stands how old it is. With `--json` a program gets the same.

- **Name your projects first,** each with its whole path, under `projects` in the [device settings](reference/formats.md#device-settings-configjson). A project in which Wizzed works and that stands in no list is named in a warning.
- **It asks no agent.** The limits are the last ones that `wz` or the usage guard read. If a window began again since, they are `unknown`. To ask now: `wz doctor --agents`.
- **A project that cannot be read** is named with the reason. The others are shown, and the exit code is 1.
- **It changes nothing.** A session that `wz` started for one package is refused: it gets only its own project.

## Keep the documents true
Name the documents in the profile under `documents`. The final check then looks at them:

- **Links and anchors** inside the project must lead somewhere. Addresses outside are counted, not tried.
- **Examples** with a mark must do what the text says. [How to mark one](reference/examples.md).
- **Entry points:** with `entryPoints` in the profile, each name that this command prints must stand in a document of the kind `reference` or `use`.

Only a fault that your change brings makes the check fail. Older ones are shown as `old`.

Six kinds of documentation are expected of every component: `start`, `use`, `reference`, `develop`, `operate` and `changes`. A missing one is named and stops nothing. If a component does not need one, say why under `documentsLeftOut`.
