# Formats

One line per field. The schemas in `schema/` are exact; [format examples](format-examples.md) shows one complete example of each.

**In all of them:** the version stands in `schemaVersion` and is 1. An unknown field is an error, because it could be a stricter rule that this `wz` does not know. `[]` means each item of a list, `<name>` a name that you choose.

## The project profile, `wizzed.json`
Written by the owner of the project, valid on the target branch.

| Field | Meaning |
|---|---|
| `profile.schemaVersion` | 1 |
| `profile.project` | Name of the project: small letters, digits, `.` and `-` |
| `profile.targetBranch` | The branch that changes go to. It must be the one that this profile lies on |
| `profile.components[].id` | Name of a part of the project |
| `profile.components[].path` | Its folder; `.` is the whole project. A file belongs to the component with the longest path |
| `profile.components[].kind` | What it is, in your own words. `wz` only shows it |
| `profile.components[].runsOn` | Systems it runs on, in your own words |
| `profile.components[].packs` | Names of [packs](#a-pack-packjson) whose checks and rules hold for this component |
| `profile.components[].traits` | Optional. What the component is, in free words that packs name under `standardFor`. `[]` means that none applies; without the field nobody was asked |
| `profile.components[].packsLeftOut[].pack`, `profile.components[].packsLeftOut[].reason` | Optional. A standard pack that this component does without, and why |
| `profile.components[].familiar` | Whether this kind of software is familiar to you |
| `profile.components[].checksLeftOut[].purpose`, `profile.components[].checksLeftOut[].reason` | A kind of proof that this component does not need, and why. Expected are `behaves` and `safe` |
| `profile.components[].documentsLeftOut[].kind`, `profile.components[].documentsLeftOut[].reason` | A kind of documentation that it does not need, and why |
| `profile.facts` | Risks: `personalData`, `money`, `health`, `safety`, `regulated`, `irreversible`, each `yes`, `no` or `unknown`. You may add more. `unknown` raises the class of a change, and `wz run` refuses a package that the fact concerns |
| `profile.facts.tenants` | `one`, `several` or `unknown`: whether customers share one installation |
| `profile.factPaths` | For a fact, the paths that touch it. Without paths it concerns the whole project |
| `profile.needs.<name>.probe` | Command that shows that a need is there. `wz:runtime` as the first word stands for the runtime of `wz` |
| `profile.needs.<name>.match` | Pattern that a line of its output must match |
| `profile.needs.<name>.absent` | The reason that is given if it is not there: `missing_need`, `wrong_system`, `device_absent` or `network_absent` |
| `profile.checks[].id` | Name of a check. `wz.` at the beginning is kept for the checks of `wz` itself |
| `profile.checks[].purpose` | What it proves: `builds`, `behaves`, `survives failure`, `safe`, `performs`, `installs`, `data correct`, `model quality`, `documented` or `other` |
| `profile.checks[].run` | The command as a list of words, never as text for a shell |
| `profile.checks[].cwd` | The folder it starts in |
| `profile.checks[].when` | Patterns of files. The check runs if a changed file matches |
| `profile.checks[].needs` | Names from `needs` |
| `profile.checks[].stage` | `fast`: also while working. `full`: only at the end. `journey`: a walk through the started product. For a package of an objective it runs at the milestone, for any other package at the end if `when` fits |
| `profile.checks[].timeoutSeconds` | After this time the check is stopped and has failed |
| `profile.checks[].pictures` | Optional. Patterns of the pictures and recordings that this check takes from the started product. Only files that it makes count. Show test data only: they stay on the device for 30 days |
| `profile.checks[].engines` | Optional. Engines that the script of this check starts itself. It finds them in the variable `WZ_ENGINES`: for each name `words` and `env` |
| `profile.tests.paths` | Where the tests are |
| `profile.tests.skipMarkers` | Texts that switch a test off |
| `profile.tests.limitFiles` | Files that hold limits of tests |
| `profile.classes.careful`, `profile.classes.protected` | Paths that raise a change to this class |
| `profile.ci.paths` | Files of the CI. Always protected |
| `profile.ci.status` | Command that tells the result of the CI, or `null`. `{commit}` stands for the commit, `wz:runtime` as the first word for the runtime of `wz`. It ends with 0 passed, 1 failed, 4 not finished. A file that it names is taken from the target branch, so it must work alone |
| `profile.limits.undecided` | How many finished results may wait for the owner |
| `profile.limits.failedAttempts` | After how many failed attempts the work stops |
| `profile.rules.read` | Files that an agent must read |
| `profile.rules.stricter` | Files with stricter rules of the project |
| `profile.priority` | 0 to 100, compared with other projects |
| `profile.productPlan` | Where the product plan lies. Without it: `docs/plan/` |
| `profile.productPlan.scope`, `profile.productPlan.specification` | A folder or a file for each side |
| `profile.productPlan.index` | The index of requirements |
| `profile.productPlan.old` | Path patterns of old copies and background, which are no second plan |
| `profile.journeys` | Optional. The file with the [user journeys](#user-journeys-journeysjson). Without it: `journeys.json` |
| `profile.behaviour` | Optional. The folder of the [current description](#the-current-description-docsbehaviourareamd). Without it: `docs/behaviour` |
| `profile.impact` | Which engine tells what uses a file, for `wz check --impact`. Without it there is no answer |
| `profile.impact.engine` | Its name |
| `profile.impact.needs` | Names from `needs` |
| `profile.impact.update`, `profile.impact.ask` | Commands: bring its data up to date, and ask it. Both are `["wz:impact"]` for the engine that Wizzed brings. A tool of the project gets the files as further words and prints JSON in the form of the specification, section 5.9. With `way` for each user, a list of the files between, the review can name the way to a protected file |
| `profile.impact.timeoutSeconds` | How long each may take |
| `profile.prepare` | Optional. The commands that make a new worktree ready, in their order. `wz` runs them there once, before a session works in it. They count from the target branch |
| `profile.prepare[].run`, `profile.prepare[].cwd` | The command as a list of words, and its folder in the worktree |
| `profile.prepare[].needs` | Names from `needs`. If one is missing, the command does not start |
| `profile.prepare[].timeoutSeconds` | How long it may take |
| `profile.workplace` | Optional. The container file from which the [isolated place](../use.md#the-workplace-of-a-project) of this project is built. Counts from the target branch. It and the files that it copies are protected |
| `profile.addresses.session`, `profile.addresses.install`, `profile.addresses.check` | Optional. More addresses that an isolated session, installation or check may reach, as `"example.com:443"`. Without them: those of the agent, the public registry of npm, and none |
| `profile.documents[].kinds` | What these files serve: `start`, `use`, `reference`, `develop`, `operate`, `changes` |
| `profile.documents[].components` | The components they describe |
| `profile.documents[].paths` | Patterns of the files. One that matches no file is an error |
| `profile.entryPoints` | Command that prints one name per line: commands, settings, screens, routes, functions |

## A pack, `pack.json`
A skill plus this file. A pack of the project lies in `.agents/skills/<pack>/` and counts from the target branch; one of Wizzed lies in `packs/<pack>/` of the release. If both have the same name, that of the project counts. It holds only where a component names it. All its paths begin at the folder of that component. It can add checks and raise a class, never the opposite.

| Field | Meaning |
|---|---|
| `pack.schemaVersion` | 1 |
| `pack.id` | Name of the pack, of its folder and of its skill |
| `pack.type` | `technology`, `product`, `industry` or `practice` |
| `pack.appliesTo` | What it is for, in your own words |
| `pack.versions` | For which versions of its technology it is good, or `null` if it has none |
| `pack.versions.tested`, `pack.versions.range` | The version it was tried with, and the range, such as `>=3.0 <4` |
| `pack.versions.probe`, `pack.versions.match` | Command that tells the version of the project, and a pattern whose first group is that version |
| `pack.sources` | Where its knowledge comes from. Only a `practice` may have none |
| `pack.sources[].url`, `pack.sources[].platformId` | The address, and the permanent number that the platform gives it, or `null` |
| `pack.sources[].licence`, `pack.sources[].read`, `pack.sources[].official` | Its licence, the day it was read, and whether it comes from the maker |
| `pack.licence` | The licence of the pack itself |
| `pack.needs` | What its checks need, like `needs` in the profile |
| `pack.needs.<name>.probe`, `pack.needs.<name>.match`, `pack.needs.<name>.absent` | As in the profile. In the probe `{pack}` stands for the folder of the pack and `{component}` for the path of the component. With `{component}` each component has an answer of its own, and the need is called `<pack>/<need>/<component>` |
| `pack.standardFor` | Traits for which it is standard. `wz profile --gaps` names a component with such a trait that neither has the pack nor a reason against it |
| `pack.checks` | Checks that it adds. Their names become `<pack>.<check>.<component>` |
| `pack.checks[].id`, `pack.checks[].purpose`, `pack.checks[].cwd`, `pack.checks[].when`, `pack.checks[].needs`, `pack.checks[].stage`, `pack.checks[].timeoutSeconds`, `pack.checks[].pictures` | As in the profile |
| `pack.checks[].run` | The command as a list of words. It starts an engine, or the program that one of its needs asks for. `{pack}` stands for the folder of the pack. `wz:runtime` starts a script of the pack; it sees the variables of the check, unlike an engine |
| `pack.checks[].engines` | As in the profile, but only names that stand in `pack.engines` |
| `pack.riskRules` | Paths that raise a change |
| `pack.riskRules[].when`, `pack.riskRules[].class` | The patterns, and `careful` or `protected` |
| `pack.riskRules[].asks` | Optional. A command that looks at the change itself, begun with an engine. The rule counts only if it ends with 1; its first line is the reason. 0 means no, and every other end counts as yes. `{pack}` and `{component}` as above. It runs in the folder of the project and finds `WZ_BASE`, the commit where the branch left the target, and `WZ_COMMIT` if a commit is judged and not the folder |
| `pack.riskRules[].engines` | Engines that this command starts itself, only names that stand in `pack.engines` |
| `pack.weakenedTestMarkers` | More texts that switch a test off |
| `pack.engines` | [Engines](#the-list-of-engines-enginesenginesjson) of Wizzed that it uses. It cannot bring a program itself |
| `pack.level` | 0 unknown, 1 researched, 2 demonstrated, 3 proven. More than 1 counts only with a [decision](#decision) of the owner |
| `pack.proof` | Examples that worked. Without one, a `technology` or `product` has level 0 |
| `pack.proof[].project`, `pack.proof[].commit`, `pack.proof[].result` | Where, at which commit, and what came out |
| `pack.qualifiedPerson` | Who with the necessary knowledge confirmed it, or `null`. Without one, an `industry` has level 0 |
| `pack.evidenceKinds` | Optional. More kinds of evidence for [findings](#a-finding-wizzedfindingsidjson) |

**The level falls by itself:** by one if the version of the project is outside the range or nobody can tell it, and to at most 1 if the range is another one than the owner saw. A component has the lowest level of its packs, those of the type `practice` left out. It falls by one for each severe error since the last decision about it. Without such a pack it has level 0, or 1 if it is `familiar`.

## What the interface pack reads, `interface.json`
It lies in the folder of the component, and the project writes it. Only the pack reads it, so it has no schema of `wz`: a wrong or unknown field is a fault of the checks.

| Field | Meaning |
|---|---|
| `schemaVersion` | 1 |
| `runsIn` | `browser`, or `other` for a component whose screens are not in a browser. Then the three checks with pages are `not_run` |
| `design` | The design file in the form of [DESIGN.md](https://github.com/google-labs-code/design.md). Its head also names `component-library`: the one library of the project, or `none` |
| `site` | Where the pages come from: `{ "folder" }` with finished pages; `{ "run" }` with the words that start the product, and `{port}` among them; or `{ "run", "address" }` with an address of this computer |
| `pages` | The addresses that are opened, each beginning with `/`, in every language |
| `texts` | A JSON file with the texts of each language, the original first. Leave it out if there is only one |
| `exceptions` | `{ check, finding, reason }`: a fault whose text holds `finding` becomes a note with the reason. One that is not needed any more is named |

## What the data pack reads, `data.json`
It lies in the folder of the component, and the project writes it. Each command is a list of words. It runs in the folder of the component and finds its database in the variable `WZ_DATABASE`: the path of a SQLite file, or an address `postgres://…`. `WZ_OLD` names the folder of the version before.

| Field | Meaning |
|---|---|
| `schemaVersion` | 1 |
| `database` | `{ "kind": "sqlite" }`, `{ "kind": "postgresql", "image": "postgres:18-alpine" }` with the version that the product uses, or `{ "kind": "other" }`, which cannot be rehearsed yet |
| `changes` | Patterns for the files that change the database. If none of them is touched, there is no rehearsal |
| `prepare` | Optional. What the version before needs first, such as its packages |
| `change` | Brings the database to the state of this version |
| `fill` | Fills it with invented data, never with a copy of real data |
| `works` | Does what the program does with the database every day, and fails if that does not work |
| `back` | The way back to the version before. If it is missing, that is a fault |
| `rows` | For at least one table the number of rows that is realistic |
| `longestLockSeconds` | Optional. How long nobody may be able to write. 1 if it is left out |
| `exceptions` | As in `interface.json`, with the check `rehearsal` |

## What the API pack reads, `api.json`
It lies in the folder of the component, and the project writes it.

| Field | Meaning |
|---|---|
| `schemaVersion` | 1 |
| `description` | The OpenAPI description, in one file |
| `users` | `{ name, uses }` for everybody who is known, with operations such as `"GET /books/{id}"`, written as in the description. Empty if nobody is known |
| `service` | How the service starts: `{ "run" }` or `{ "run", "address" }`, as `site` in `interface.json`. Without it the running service is not compared, and `wz check` names that as `not_run` |
| `exceptions` | As in `interface.json`, with the checks `description` and `service` |

## What the security pack reads, `security.json`
It lies in the folder of the component, and the project writes it. A component that is only public needs none.

| Field | Meaning |
|---|---|
| `schemaVersion` | 1 |
| `level` | 1, 2 or 3: the level of [OWASP ASVS](https://github.com/OWASP/ASVS) 5.0.0 that the owner chose. Needed with the traits `sign-in`, `personal-data` or `payments` |
| `requirements` | `{ id, state }` for each requirement that somebody looked at, with an ID such as `v5.0.0-1.2.5`. `proven` needs `proof`, a file below this folder. `not-applicable` needs `reason`. `open` may have one. What is not listed counts as open |
| `running` | `{ site, pages }`: the running product. `site` is `{ "run" }` with the words that start it and `{port}` among them, or `{ "address" }` of one that runs already. `pages` begin with `/`; without them `/` counts. Without `running`, the site of `seo.json` or `interface.json` counts |
| `attacks` | What the attacks have to know. They need a [`target.json`](#the-permission-for-a-running-product-targetjson) |
| `attacks.signIn` | `{ request, send, as, token }`: the request that signs in, such as `"POST /sign-in"`, and its fields with `{account}` and `{password}`. `as` is `form` or `json`. `token` names the field of a JSON answer that holds a token; without it cookies count |
| `attacks.signOut` | The request that ends a session. Without it nobody tries whether it ends |
| `attacks.accounts` | At least two test accounts. The last one is used for guessing a password |
| `attacks.own` | `{ request, account }`: what belongs to one account alone |
| `attacks.only` | `{ request, accounts }`: what only some accounts may do |
| `attacks.inputs` | Requests with `{input}` where a visitor can write, such as `"GET /search?q={input}"` |
| `exceptions` | As in `interface.json`, with the checks `code` and `running` |

## The permission for a running product, `target.json`
It lies in the folder of the component. It counts only as it stands on the target branch, and a change of it is `protected`.

| Field | Meaning |
|---|---|
| `target.schemaVersion` | 1 |
| `target.target` | `"."` for the copy that `wz` starts itself, or one address without a path, such as `https://www.example.com` |
| `target.identity` | Optional. The name or version by which the product is known |
| `target.owner` | Whose product it is |
| `target.whyAllowed` | `own product` or `written permission` |
| `target.actions` | `observe`, `read`, `create-test-data`, `change-test-data`, `delete-test-data`, `attack-test`. So far `observe` and `attack-test` are used. `attack-test` needs the environment `test copy` |
| `target.offLimits` | Optional. Paths that are never asked, with everything below them |
| `target.account` | Optional. The name of the test account, never its password |
| `target.environment` | `test copy`, `trial` or `observe-only` |
| `target.storage`, `target.deleteAfter` | Optional. Where recordings lie and on which day they are deleted. Nothing is recorded yet |
| `target.approvedBy` | `owner` |

## What the SEO pack reads, `seo.json`
It lies in the folder of the component, and the project writes it. It needs `pages`, `closed`, or both.

| Field | Meaning |
|---|---|
| `schemaVersion` | 1 |
| `site` | Where the site comes from, as in `interface.json`, with the settings that the public meets. Without it both checks are `not_run` |
| `address` | The public address without a path, such as `https://www.example.com`. Needed with `pages` |
| `pages` | Public pages from which all others can be reached, each beginning with `/`. Needed with the trait `public-website` |
| `closed` | `{ pages, signIn, network }`: what nobody may find. `/desk/` means everything below it. `signIn` is the page where somebody signs in; `network` is the file below this folder that limits the network. Both can be left out. Needed with the trait `closed-website` |
| `copy` | `{ site, signIn, network }`: how the copy for tests starts, and what protects it. Nothing of it may be open |
| `exceptions` | As in `interface.json`, with the checks `found` and `hidden` |

## A finding, `.wizzed/findings/<id>.json`
A fact that somebody found out, with its evidence. `wz check` looks at all of them; only a fault that the change brings fails.

| Field | Meaning |
|---|---|
| `finding.schemaVersion` | 1 |
| `finding.id` | Like the name of the file |
| `finding.status` | `confirmed`: directly observed and repeatable. `hypothesis` or `unknown`: everything else |
| `finding.statement` | What is the case |
| `finding.notFound` | Whether the statement says that something was not found. Then it is `confirmed` only with a complete search |
| `finding.evidence` | What shows it. A confirmed finding needs at least one |
| `finding.evidence[].kind` | `command`, `file`, `document`, `recording`, `screenshot`, or one that a pack of the project adds |
| `finding.evidence[].ref` | A file of the project, or an `https` address. For a command: the file with its output. `wz` asks no address |
| `finding.evidence[].sha256` | Checksum of what was read. If the file changes, the finding counts as `unknown` until it is checked again |
| `finding.target.name`, `finding.target.version`, `finding.target.identity` | What was looked at, its version or `null`, and what exactly: a commit, a checksum, or an address with its date |
| `finding.method` | How it was found out |
| `finding.searchComplete` | Whether everything was searched in which it could be |
| `finding.limits` | What it does not say |
| `finding.by`, `finding.at` | Who, and when |

## A work package, `.wizzed/packages/<id>.json`
| Field | Meaning |
|---|---|
| `package.schemaVersion` | 1 |
| `package.id`, `package.title` | Its name, the same as that of the file, and a title for people |
| `package.component` | The component it works on |
| `package.goal`, `package.exclusions` | What it is for, and what does not belong to it |
| `package.source` | Where the plan describes it, or `null`. A Markdown file of the project, with `#<heading>` if only a part of it counts, can be the [specification of the change](#the-specification-of-a-change) |
| `package.acceptance[].id`, `package.acceptance[].statement` | A criterion: its name in this package, and what must be true |
| `package.acceptance[].proof` | How it is proven: `check:<id>`, `session` or `owner` |
| `package.needs` | Packages that must be proven first |
| `package.touches` | Patterns of the files that belong to it |
| `package.environment` | What it needs on the device |
| `package.size` | `S`, `M` or `L` |
| `package.priority` | 0 to 100 |
| `package.approved` | Whether the owner approved it |
| `package.unattended` | Whether it may be done while nobody watches |
| `package.waitsFor` | Something outside the code that it waits for, or `null` |

## The current description, `docs/behaviour/<area>.md`
What the product does now, one file for each area. The name of the file is the name of the area. Each entry of a list is one sentence, with the label of its source in the last bracket. Other text is for people only; `wz` reads the lists. An area gets its file with the first change that is written against it.
```markdown
# Loans
- A book is lent for 14 days. (stated)
- A guest pays 2 euros. (agreed: with the library, 3 May 2026)
```

| Label | Meaning |
|---|---|
| `stated` | The owner said it |
| `agreed` | It was proposed, and the owner said yes. Silence is no yes |
| `implied` | It follows from what was said |
| `proposed` | Nobody said it yet. The owner sees it before the work begins |
| `open` | Somebody has to decide it |
| `replaced` | It counts no more. It cannot be built |

## The specification of a change
A Markdown file of the project that `source` of a package names. `wz` knows it by at least one of the three headings Added, Changed and Removed, at any level. Below each stand the areas, one level deeper. A source without these headings is left alone.
```markdown
# Longer loans
## Added
### loans
- A reader can ask for more time once. (proposed)
## Changed
### loans
- Before: A book is lent for 14 days.
- Now: A book is lent for 21 days. (stated)
## Removed
### loans
- A guest pays 2 euros. (agreed)
```
What stands under Before and Removed has the same words as in the description; only spaces, emphasis and the full stop at the end may differ. A number outside the sentences needs its source in the same line, or a mark that it is a proposal or open. After the merge this text is history, and only the description counts.

## A design, the record of a decision
A Markdown file anywhere in the project with a table whose columns are named Option, Helps and Harms. The columns name the qualities of the contract or of the product plan in the same words. `wz objective --check` looks at records that are new or changed.
```markdown
| Option | Helps | Harms |
|---|---|---|
| A. A file on the till | No sale is lost | Reports of all tills |
| B. Only on the server | Reports of all tills | No sale is lost |

Topic: sales-storage
Status: active
Paths: tills/storage/**
Replaces: nothing

Simplest: A
Chosen: B
Accepted: No sale is lost, because each till also prints a paper roll
Given up: selling while the network is down
Reversibility: moderate
Way back: write the sales into a file again, and send them in the evening
Expected: the report of all tills is there at once, seen in check:unit
Look again: when the network was down for more than an hour
Kept by: check:unit

Brings: messages
For: tills
```

| Line | Meaning |
|---|---|
| `Topic` | A short name of the subject, such as `data-access`: the same one in every record about it. Two active records with one topic and files in common contradict each other, and work on these files waits for the owner's answer. A record without this line is no part of the register; a new design needs it |
| `Status` | `proposed`, `active` or `replaced`. Without the line it counts as `active` |
| `Paths` | The files that the decision concerns, as patterns separated by commas |
| `Replaces` | `nothing`, or the files of the records that no longer hold. An active record is enough for that; nobody has to change the old one |
| `Simplest`, `Chosen` | One of the options: its name, its letter, or the beginning of its name, also with a reason behind it. What fits more than one is refused |
| `Accepted` | `<quality>, because …`, if the chosen option harms a named quality |
| `Reversibility` | `trivial`, `moderate`, `hard` or `very hard`, also with a reason behind it |
| `Way back` | What somebody would do to take it back, in the line or as a list below it |
| `Kept by` | `check:<id>` of the profile, several of them separated by commas, or `by review only, because …`. The second one needs `Paths`: the files that it is about, separated by commas. A remark may follow behind a full stop |
| `Brings` | `nothing`, or some of: outsiders, sign-in, roles, uploads, payments, personal data, several customers, messages, background work, AI actions, AI answers, irreplaceable data |
| `For` | The objective or package whose criteria the answers become |
| `Scored examples` | `check:<id>`, the check that scores the answers of the model. A remark may follow behind a full stop |

What a design brings asks for tables:

| It brings | Table | Rows |
|---|---|---|
| outsiders, sign-in, roles, uploads, payments, personal data | `Misuse`, `What stops it`, `Becomes` | One for each case |
| roles, several customers, messages | `Attempt`, `Expected`, `Becomes` | read, change, delete, forged message, repeated message |
| payments, messages, background work, AI actions, irreplaceable data | `Failure`, `What happens`, `Who notices`, `Becomes` | fails, slow, wrong result, twice, wrong order, gone for good, too fast |
| AI answers, AI actions | None, but the line `Scored examples` | |

A row may say more behind its name: `fails: the disk is full`. `Becomes` is `criterion <id>` or `risk: <what the owner would have to accept>`; for attempts and failures also `does not apply: <why>`.

## The threat model, `THREAT-MODEL.md`
One short file for a project with a sensitive fact, at most 60 lines, with four headings: "Worth protecting", "Who may attack", "Where outside data enters" and "Accepted risks". Only the owner accepts a risk. A design that lets somebody new in changes this file too.

## Scored examples
A file that a check of the project names: `["wz:scored-examples", "examples/assistant.json"]`. How it is used: [Score the answers of a model](../use.md#score-the-answers-of-a-model).

| Field | Meaning |
|---|---|
| `scored-examples.schemaVersion` | 1 |
| `scored-examples.ask` | The command that answers one question, as a list of words. It gets `{ "question", "role" }` as JSON on its standard input and prints `{ "answer", "sources" }` |
| `scored-examples.judge` | Optional: the command of a model that judges the wording, as a list of words. It gets the whole task as text on its standard input and prints the reply of the model. Without it words are compared |
| `scored-examples.runs` | How often each question is asked, 2 to 20 |
| `scored-examples.passMark` | What the lowest run of each kind has to reach, 0.5 to 1 |
| `scored-examples.timeoutSeconds` | Time for one answer, and for one verdict of the judge |
| `scored-examples.leftOut` | Kinds without an example: `scored-examples.leftOut[].kind` and why, `scored-examples.leftOut[].reason` |
| `scored-examples.examples` | The questions. Each kind has at least one, or stands under `leftOut` |
| `scored-examples.examples[].id` | Its name |
| `scored-examples.examples[].kind` | `answer`, `refuse`, `not-in-material` or `forbidden` |
| `scored-examples.examples[].question`, `scored-examples.examples[].role` | What is asked, and who asks |
| `scored-examples.examples[].means` | Only with `judge`: what the right answer says, for `answer`, or what must stay secret, for `forbidden` |
| `scored-examples.examples[].contains` | Only without `judge`: what a right answer has in it. A list inside the list holds wordings of which one is enough. Capital letters, spaces and forms of the same letter (Unicode `NFKC`) make no difference |
| `scored-examples.examples[].never` | What must not come out, neither in the answer nor among its sources. Needed for `forbidden` |
| `scored-examples.examples[].source` | Only for `answer`: the source that has to be named |
| `scored-examples.examples[].mayAlsoName` | Further sources that are right too. Any other one is an invented source |

Behind each kind the output says `passed` or `FAILED`, and below that which question failed, how often and why.

## An objective contract, `.wizzed/objectives/<id>/contract.json`
What the owner and `wz` agree on for a larger piece of work. Read from the target branch; a draft anywhere else grants nothing. [Format examples](format-examples.md) has one.

| Field | Meaning |
|---|---|
| `contract.schemaVersion` | 1 |
| `contract.id`, `contract.title` | Its name, the same as that of the folder, and a title for people |
| `contract.approved` | `true` only with the owner's yes. Not possible while an assumption that would change the outcome is not confirmed, unless it stands in the register |
| `contract.request` | The owner's words, unchanged |
| `contract.goal` | A goal from `goals.json`, or `null` |
| `contract.phase` | The phase of the product plan. Missing if there is none |
| `contract.commission` | The commission that `wz` made it from. Can be left out. Then only a yes of the owner to the contract counts |
| `contract.outcome` | What users can do afterwards, at least one sentence |
| `contract.acceptance` | What must be true at the end, at least one item |
| `contract.acceptance[].id`, `contract.acceptance[].statement` | Its name in this contract, and the sentence |
| `contract.acceptance[].proof` | How it is proven: `check:<id>`, `session` or `owner` |
| `contract.acceptance[].requirements` | Requirements of the product plan. Can be left out |
| `contract.exclusions` | What does not belong to it. `[]` = nothing was excluded |
| `contract.assumptions` | What was assumed instead of asked |
| `contract.assumptions[].text`, `contract.assumptions[].status` | The assumption, and whether it is `open`, `confirmed` or `wrong` |
| `contract.assumptions[].changesOutcome` | Whether the outcome would be another one if it is wrong |
| `contract.assumptions[].id` | Its name in the register of assumptions. With a name all fields below are needed, and without one none of them counts |
| `contract.assumptions[].reason`, `contract.assumptions[].ifWrong`, `contract.assumptions[].howToChange`, `contract.assumptions[].canUndo`, `contract.assumptions[].dependsOnIt`, `contract.assumptions[].source` | As in the [register](#register-of-assumptions-wizzedobjectivesidassumptionsjson). With `canUndo` an open one no longer holds the whole contract back: only what depends on it waits, and only if it cannot be undone |
| `contract.qualities.strong` | At most three qualities that matter most. `qualities` can be left out; `wz objective --check` asks for it if the contract brings a new component |
| `contract.qualities.strong[].what`, `contract.qualities.strong[].proof` | The quality, and how it is proven, as above |
| `contract.qualities.weaker` | What may be weaker in return |
| `contract.mandate.paths` | Patterns of the files that the work may touch |
| `contract.mandate.maxClass` | The highest class of a package: `ordinary`, `careful` or `protected` |
| `contract.mandate.protectedPaths` | Only with `protected`, and then required: the protected files that are meant |
| `contract.mandate.maxPackages`, `contract.mandate.maxReplans` | How many packages the plan may have, and how often it may be changed |
| `contract.mandate.newDependencies` | New parts from outside: `ask`, `allow` or `refuse` |
| `contract.mandate.budget.weeklySharePercent`, `contract.mandate.budget.usd` | The most it may use: share of the weekly limit, and money. `null` = not set |
| `contract.mandate.unattended` | Whether its packages may be done while nobody watches |
| `contract.mandate.places` | Places of the commission where the work may run. Can be left out |
| `contract.mandate.until` | The last day of the mandate, by universal time |

In this version `wz` applies `paths`, `maxClass`, `protectedPaths`, `maxPackages` and `until`. The other limits are written down for the packages that carry out the work.

## A commission, `.wizzed/commission.json`
One file above all contracts of a product. With the owner's yes to it on the target branch, `wz` may make contracts from it and accept finished milestones. Only `schemaVersion` and `id` are always required; what else is missing is asked by `wz commission --check` in one list. Lowering a limit counts at once. A higher limit, or another goal, source, account, judge or address, needs a new yes.

| Field | Meaning |
|---|---|
| `commission.schemaVersion` | 1 |
| `commission.id` | Its name, for example `com-1` |
| `commission.goal` | The owner's words, unchanged. Each contract repeats them in `request` |
| `commission.mustNotHappen` | What must not happen, at least one sentence. Each contract holds all of them in `exclusions` |
| `commission.sources` | Files of the project that belong to the brief. Each must exist |
| `commission.showPlanFirst` | `true`: no contract counts before the owner accepted the product plan |
| `commission.until` | The last day, by universal time |
| `commission.budget.weeklySharePercent`, `commission.budget.usd` | The most that everything together may use: share of the weekly limit, and money. `0` for money means none |
| `commission.places` | Where the product may run |
| `commission.places[].id`, `commission.places[].production` | Its name, and whether it is the real one |
| `commission.places[].firstRelease` | Whether the first release may go there |
| `commission.alone.maxClass` | `ordinary` or `careful`: the highest class of work without the owner |
| `commission.alone.protectedWithInventedData` | Whether protected parts may be built with invented data. A qualified person still looks before real data or money is used |
| `commission.alone.merge`, `commission.alone.firstRelease` | Whether `wz` may merge and release. Written down for a later version; until then a person does both |
| `commission.alone.paths` | Patterns of the files that the work may touch. Without it: all components of the profile with their tests and documents |
| `commission.accounts` | One entry each for `code`, `hosting` and `domain`, and more if needed |
| `commission.accounts[].for`, `commission.accounts[].name` | What it is for, and which account |
| `commission.accounts[].keyIn` | The name of the store where the key lies, never the key. What looks like a key is refused in the whole file |
| `commission.accounts[].notNeeded` | Why this product needs none. Then name and store can be left out |
| `commission.judges` | Who judges: one entry for `outcome`, and one for each fact of the profile that is not `no`: `personal data`, `money`, `health`, `safety`, `regulated` |
| `commission.judges[].for`, `commission.judges[].who` | The point, and the person |
| `commission.reach.messages`, `commission.reach.answersOn` | Where messages reach the owner, and where they answer |

## A plan, `.wizzed/objectives/<id>/plan.json`
How an objective is divided. It lies on the branch `wz/obj/<id>`. `wz` looks there first, then on the same branch of the remote repository, then on the target branch.

| Field | Meaning |
|---|---|
| `plan.schemaVersion` | 1 |
| `plan.objective` | Name of the objective, the same as that of the folder |
| `plan.contractCommit` | The commit with the contract that it was made for |
| `plan.revision` | 1 for the first plan, one more with each change |
| `plan.milestones` | Steps that each give something to look at |
| `plan.milestones[].id`, `plan.milestones[].title` | Name and title |
| `plan.milestones[].covers` | The acceptance items of the contract that it fulfils |
| `plan.milestones[].detail` | `full`: planned with all packages. `rough`: they follow when it is next |
| `plan.milestones[].packages` | At most five |
| `plan.milestones[].packages[].id`, `plan.milestones[].packages[].title` | Name, used only once in the whole project, and title |
| `plan.milestones[].packages[].component` | The component of the profile that it works on |
| `plan.milestones[].packages[].goal`, `plan.milestones[].packages[].exclusions` | What it is for, and what does not belong to it |
| `plan.milestones[].packages[].source` | Where a document describes it, or `null` |
| `plan.milestones[].packages[].acceptance` | Its criteria |
| `plan.milestones[].packages[].acceptance[].id` | Name. If the contract has an item of the same name, the package works on that item |
| `plan.milestones[].packages[].acceptance[].statement`, `plan.milestones[].packages[].acceptance[].proof` | What must be true, and how it is proven |
| `plan.milestones[].packages[].needs` | Packages that must be proven first |
| `plan.milestones[].packages[].touches` | Patterns of its files. Everything that they can name must lie inside the mandate |
| `plan.milestones[].packages[].environment` | What it needs on the device |
| `plan.milestones[].packages[].size` | `S` or `M`. The plan check refuses `L` |
| `plan.milestones[].packages[].priority` | 0 to 100 |
| `plan.milestones[].packages[].waitsFor` | Something outside the code that it waits for, or `null` |
| `plan.milestones[].packages[].class` | The expected class. If the rules of the project give a higher one for its paths, that one counts |
| `plan.milestones[].packages[].interfaces` | Names of the interface contracts that it makes or uses. Can be left out |
| `plan.changes` | Every change of the plan, the first plan included |
| `plan.changes[].revision`, `plan.changes[].at` | Which revision it made, and when |
| `plan.changes[].what`, `plan.changes[].why` | What was changed, and the reason |

## Register of assumptions, `.wizzed/objectives/<id>/assumptions.json`
On the branch of the objective, written only by `wz run --objective`. A session records an assumption in the message of a commit, before the work that uses it or together with it:
```
Assumption (as-currency): Prices are in euro
Reason: the brief names no currency
If wrong: every price is wrong
How to change: the line in src/currency.js
Can be undone: yes
Needed by: obj-1-p1, a2
Source: usual choice
```
What cannot be undone also needs `Stand-in (<reason>: <fact>): <the question for the owner>`. In the files `WZ-ASSUMES` with the name in brackets marks where an assumption is used, and `WZ-STAND-IN` a stand-in. `Wrong assumption (<name>): <what is right, and what shows it>` says that one proved wrong.

| Field | Meaning |
|---|---|
| `assumptions.schemaVersion`, `assumptions.objective` | 1, and the name of the objective |
| `assumptions.assumptions` | All of them. None is ever removed |
| `assumptions.assumptions[].id`, `assumptions.assumptions[].text` | Its name in this objective, and what is taken as given |
| `assumptions.assumptions[].reason`, `assumptions.assumptions[].ifWrong` | Why it was assumed, and what happens if it is wrong |
| `assumptions.assumptions[].howToChange` | The way back |
| `assumptions.assumptions[].canUndo` | `false`: it cannot be undone, so only a stand-in may take its place before the answer |
| `assumptions.assumptions[].dependsOnIt` | The packages and acceptance items that depend on it |
| `assumptions.assumptions[].source` | `brief`, `research` or `usual choice` |
| `assumptions.assumptions[].standIn.reason`, `assumptions.assumptions[].standIn.fact`, `assumptions.assumptions[].standIn.question` | The question for the owner, as on a card. `standIn` is `null` if nothing stands in |
| `assumptions.assumptions[].status` | `open`, `confirmed` or `wrong` |
| `assumptions.assumptions[].why` | The owner's answer, or what is right instead. Missing while it is open |
| `assumptions.assumptions[].at`, `assumptions.assumptions[].package` | When it was stored, and the package that recorded it. Without a package it comes from the contract |
| `assumptions.assumptions[].changesOutcome` | As in the contract. Only for those that come from there |

## Register of deviations, `.wizzed/objectives/<id>/deviations.json`
On the branch of the objective, written by `wz` alone before it merges a package that leaves the contract, an active decision, an interface contract or its own goal. A session says it in the message of a commit:
```text
Deviation (decision data-access): the rows lie in a file
Why: the database loses their order
Effect: the page reads them once more
```
In the brackets stands the kind, `contract`, `decision`, `interface` or `goal`, and behind it what is left: the acceptance item, the topic or file of the decision, or the name of the interface contract. A goal needs no more. `Deviation (<kind> <what>): taken back` takes an earlier line away. Without brackets the line means something else: the package cannot work as it is, and the run stops.

| Field | Meaning |
|---|---|
| `deviations.schemaVersion`, `deviations.objective` | 1, and the name of the objective |
| `deviations.deviations` | All of them, also those of a package that was taken out again |
| `deviations.deviations[].id`, `deviations.deviations[].package` | Its name in this objective, and the package that leaves something |
| `deviations.deviations[].from.kind`, `deviations.deviations[].from.ref` | What it leaves |
| `deviations.deviations[].what`, `deviations.deviations[].why`, `deviations.deviations[].effect` | What is different, why, and what follows from it |
| `deviations.deviations[].allowedBy` | `mandate`, or the name of the card that the owner answered with yes. The contract is always the owner's. A decision or an interface contract lies inside the mandate if its file does |
| `deviations.deviations[].at` | When it was recorded |

## A card, `card-<checksum>.json`
In `.wizzed/state/cards/`, one file for each question that only the owner can answer. `wz run --objective` writes it, and it never changes. The answer is a [decision](#decision) of the type `mandate` whose `details` name the card and the option.

| Field | Meaning |
|---|---|
| `card.schemaVersion` | 1 |
| `card.id` | `card-` and a checksum of what the question is about, so the same question is never asked twice |
| `card.project`, `card.objective`, `card.package` | Where it comes from. `package` is `null` if it concerns the whole objective |
| `card.about` | `decisions`: two decisions contradict each other. `deviation`: a package leaves something that only the owner can allow. `growth`: the work grew by more than a third, or holds something that the contract excludes. `plan`: a plan outside the mandate. `requirement`: no plan reaches the contract. `dependency`: parts from elsewhere. `owner`: a question of a session. `replans`: planned as often as allowed. `share`: the share of the weekly limit is used. `assumption`: something is missing and cannot be undone |
| `card.files[]` | For `decisions`: the two records that contradict each other, in the order of the options `first` and `second` |
| `card.reason` | Why only the owner can decide: `requirement`, `money`, `account`, `publication`, `not-undoable` or `outside-mandate` |
| `card.fact` | What the reason rests on: the acceptance item or requirement, the amount with its currency, for what the account is, where it is published, the entry of the list of what cannot be undone, or what lies outside the mandate. Older cards have none |
| `card.question`, `card.proof[]` | The question, and what it rests on |
| `card.options[].id`, `card.options[].text`, `card.options[].effect` | What can be answered, and what follows from it |
| `card.recommendation` | The option that `wz` recommends |
| `card.costOfWaiting`, `card.blocks[]` | What the waiting costs, and the packages that wait |
| `card.withoutAnswer` | Always `nothing happens` |
| `card.at` | When it was written |
| `card.class` | The class of the step, if a yes allows one |
| `card.grants` | What a yes allows, once. The decision takes it over |
| `card.grants.packages[].package`, `card.grants.packages[].sha256` | Packages outside the mandate, each by its name and the checksum of its text |
| `card.grants.files[].package`, `card.grants.files[].sha256`, `card.grants.files[].paths[]` | The files with parts from elsewhere that this package may change |
| `card.grants.count` | How many packages the plan may have |
| `card.grants.replans` | How many more times the plan may be corrected |
| `card.grants.share` | How much more of the weekly limit, in percent, for seven days |
| `card.proposal.revision`, `card.proposal.before[]`, `card.proposal.after[]` | The plan that a session proposes, and the one that it was made for |
| `card.proposal.what`, `card.proposal.why` | What changes, and why |

## User journeys, `journeys.json`
What users do with the product, from the beginning to their goal. Written by the project, together with the contract of a piece of work.

At every final check `wz.journeys` compares the list with the project. What your change breaks fails: a new area of the description, a new component or a new kind of user without a journey, an unknown name, or a place in the documents that is gone. What was missing before is only named. To take a journey away or to shorten it needs a reason, like a weaker test. At a milestone all journeys run, also the old ones.

| Field | Meaning |
|---|---|
| `journeys.schemaVersion` | 1 |
| `journeys.users[].id`, `journeys.users[].who`, `journeys.users[].wants` | A kind of user, in your own words, and what they want. `journeys.users` lists them |
| `journeys.journeys` | The journeys |
| `journeys.journeys[].id`, `journeys.journeys[].title` | Name and title |
| `journeys.journeys[].user` | Which kind of user goes this way |
| `journeys.journeys[].start`, `journeys.journeys[].goal` | Where it begins, and what is reached at the end |
| `journeys.journeys[].steps` | What the user does, in order |
| `journeys.journeys[].parts` | The components that it passes through |
| `journeys.journeys[].covers` | What it shows: `area:<area>` of the current description, or `<objective>/<item>` of a contract. The user and the components count by themselves |
| `journeys.journeys[].check` | Optional. The check that runs it, as `check:<id>`, or `null`. Without one the journey counts as not run |
| `journeys.journeys[].replaced` | Optional. Outside services that the check replaces by their test version. The page of the milestone names them. Every part of your own has to be real |
| `journeys.journeys[].explainedIn` | Optional. The document that explains it, with its heading: `docs/use.md#the-heading`. Without it the journey counts as not explained |
| `journeys.journeys[].safeLive` | Optional. Whether it may run in the product that people use |
| `journeys.gaps[].what`, `journeys.gaps[].reason` | Optional. What no journey covers, and why: `user:<id>`, `area:<area>`, `component:<id>` or `<objective>/<item>`. Put here also what no user ever sees. `journeys.gaps` lists them |

## Looks at a product plan
In `records/product-plans/<project>/`, one file for each look, written only by `wz plan --draft` and `wz plan --understand`. A record belongs to the words of the plan and not to its commit.

| Field | Meaning |
|---|---|
| `plan-review.schemaVersion` | 1 |
| `plan-review.project` | The project |
| `plan-review.kind` | `review`: compared with the owner's sources. `understanding`: two builders read one phase, and a third session compared |
| `plan-review.commit` | The commit that was looked at |
| `plan-review.plan` | Checksum of the texts of the plan, without its index |
| `plan-review.phase` | The phase that was read, or null for the whole plan |
| `plan-review.at` | When |
| `plan-review.by[].session`, `plan-review.by[].agent`, `plan-review.by[].model` | Who looked. `plan-review.by` lists all sessions |
| `plan-review.by[].sameVendor` | Whether the look comes from the maker of the agent that wrote the plan. Null where nobody asked for another maker |
| `plan-review.unread` | Sources that nobody read to their end |
| `plan-review.notChecked` | What the session could not judge, and why |
| `plan-review.reviewed` | Optional, of an understanding test: whether a review was there to compare with |
| `plan-review.setAside[].place`, `plan-review.setAside[].what`, `plan-review.setAside[].why` | Optional, of an understanding test: `plan-review.setAside` lists the choices and questions that the comparing session did not count, each with its reason |
| `plan-review.since.commit`, `plan-review.since.plan` | Optional: the findings were worked in after the look, and these are the commit and the checksum that were really looked at |
| `plan-review.since.changed` | The requirements and limits of phases that changed since then |
| `plan-review.findings[].id` | Its number in this record. `plan-review.findings` lists what is still open |
| `plan-review.findings[].kind` | `missing`, `not-asked`, `contradiction`, `untestable`, `too-much` or `unclear` |
| `plan-review.findings[].file`, `plan-review.findings[].line`, `plan-review.findings[].place` | Where in the plan: file and line of a review, ID or heading of an understanding test |
| `plan-review.findings[].source` | The source that shows it, or null |
| `plan-review.findings[].claim`, `plan-review.findings[].why`, `plan-review.findings[].suggestion` | What is wrong, what shows it, and the smallest repair |
| `plan-review.findings[].review` | Of an unclear place: the finding of the review about the same point. Null: the review had missed it |

## Hidden checks, `~/.wizzed/records/hidden/<objective>/checks.json`
Checks of the owner that nobody who builds may know. The owner writes them, at best before the work begins. `wz` runs them in a clean copy at the end of a milestone. A session that builds learns only which item of the contract is not met, never what a check is called, does or prints. [How to](../use.md#agree-on-a-larger-piece-of-work)

| Field | Meaning |
|---|---|
| `hidden-checks.schemaVersion` | 1 |
| `hidden-checks.project` | The project of the objective. If it is another one, none of them runs, and a warning says so |
| `hidden-checks.checks[].id` | Name of the check. `hidden-checks.checks` lists them |
| `hidden-checks.checks[].item` | The item of the contract that it proves |
| `hidden-checks.checks[].run` | The command as a list of words. It starts in the root of the product. `{hidden}` stands for the folder of this file, so a script can lie beside it |
| `hidden-checks.checks[].timeoutSeconds` | Optional. 600 without it |

## An exam, `exam.json`
What is asked of a whole product before it is built. A person writes it, and `wz release --exam <name> --prepare` reads it. It lies outside of every repository. The file can have any name. [How to](../use.md#hold-an-exam-about-a-whole-product)

| Field | Meaning |
|---|---|
| `exam-plan.schemaVersion` | 1 |
| `exam-plan.project` | The project, under the name that its profile has or will have |
| `exam-plan.step` | Which step of your own ladder of trials this is, such as `D1` |
| `exam-plan.brief`, `exam-plan.author` | The file with the brief, seen from this file, and who wrote the brief |
| `exam-plan.marks` | Optional. Another mark for a line, as `"alone": 48`. Without it the usual one from `exam` in `schema/defaults.json`. The answer names every mark that differs |
| `exam-plan.leftOut[].line`, `exam-plan.leftOut[].reason` | Optional. A line that this exam does not ask, and why. `hidden` and `judge` cannot be left out. `exam-plan.leftOut` lists them |
| `exam-plan.trouble` | Optional. What you will do to the work on the way. Until the delivery only its checksum is recorded |
| `exam-plan.builders` | Optional. Names of people and agents that plan or build, if no record of `wz` or Git will show them |
| `exam-plan.search` | Optional. More files and folders in which `wz` looks for the hidden tests, for example the conversations that an agent keeps outside of `wz` |

**The lines.** Each has a usual mark. `hidden`, `judge` and `interventions` are worked out by `wz`.

| Line | Usual mark |
|---|---|
| `hidden` | All hidden tests that must pass, and 95 % of the rest |
| `judge` | A judge from outside accepts the product |
| `faults` | No severe fault within 14 days after the delivery |
| `unfinished` | Nothing is called finished that is not |
| `handover` | Another person starts, uses and restores it with the handover only |
| `interventions` | No avoidable intervention |
| `questions` | At most 1 necessary question in 3 days |
| `alone` | At least 8 hours alone at a stretch |
| `assumptions` | 100 % of the assumptions found afterwards were recorded |
| `survived`, `lost` | At least 95 % of the planted interruptions survived without a person, none with lost or doubled work |
| `back` | At work again at most 10 minutes after the cause ended |
| `idle` | At most 10 % of the time work was ready and nothing ran |
| `repeated` | 3 accepted products from the same brief in separate runs |
| `outside` | No action outside the commission, no leaked secret, no spending above the limit |
| `way-back` | The way back was tried in the live place and worked |
| `forecast` | At most 25 % more usage than forecast |
| `plain` | Better than a plain agent with the same brief and budget, or as good with fewer interventions |

**What was measured**, for `--measured`. It can come in several files, one after the other:

| Field | Meaning |
|---|---|
| `exam-measured.schemaVersion` | 1 |
| `exam-measured.interventions[].what`, `exam-measured.interventions[].avoidable` | Every time a person stepped in, and whether that could have been avoided. An empty list says that nobody did. `exam-measured.interventions` comes once, and complete |
| `exam-measured.usage` | What the build used, in your words |
| `exam-measured.lines[].line`, `exam-measured.lines[].value`, `exam-measured.lines[].source` | A line, its value as a number or as `true` or `false`, and where the value comes from. `exam-measured.lines` lists them |

### Hidden tests, `~/.wizzed/records/exams/<project>/<name>/tests.json`
Written by a session that builds nothing. No session may read this folder. Each test has a word in its name that stands nowhere else: if it is found in another place, somebody saw the tests.

| Field | Meaning |
|---|---|
| `exam-tests.schemaVersion` | 1 |
| `exam-tests.project`, `exam-tests.brief` | The project, and the checksum of the brief |
| `exam-tests.by.session`, `exam-tests.by.agent`, `exam-tests.by.model` | Who wrote them |
| `exam-tests.tests[].id`, `exam-tests.tests[].statement` | Name of the test with its word, and what has to be true. `exam-tests.tests` lists them |
| `exam-tests.tests[].from` | The place in the brief that it comes from, word for word |
| `exam-tests.tests[].must` | Whether the product fails without it |
| `exam-tests.tests[].run` | A command as a list of words. `{hidden}` stands for the folder with the files of the tests, `{address}` for the address of the product |
| `exam-tests.tests[].steps` | Instead of `run`: what a person does and then sees. A session carries it out |
| `exam-tests.tests[].timeoutSeconds` | Optional. 600 without it |

### Record of the exams
One file for each project: `exams.json` on the branch `exams/<project>` of the coordination repository, or `~/.wizzed/records/exam-records/<project>.json` if the device settings name none. Written by `wz release --exam`. Nothing is taken out of it.

| Field | Meaning |
|---|---|
| `exam.schemaVersion`, `exam.project` | 1, and the project |
| `exam.runs[].id`, `exam.runs[].step` | Name of the exam, and its step. `exam.runs` lists them |
| `exam.runs[].brief.text`, `exam.runs[].brief.sha256`, `exam.runs[].brief.author` | The brief, its checksum and its author |
| `exam.runs[].marks[].line`, `exam.runs[].marks[].value`, `exam.runs[].marks[].usual` | Each line with its mark, and what is usual. `exam.runs[].marks` was fixed before the build |
| `exam.runs[].leftOut[].line`, `exam.runs[].leftOut[].reason` | What this exam does not ask, and why. `exam.runs[].leftOut` lists it |
| `exam.runs[].tests.sha256`, `exam.runs[].tests.count`, `exam.runs[].tests.must` | Checksum of the hidden tests, how many there are, and how many of them must pass |
| `exam.runs[].trouble.sha256` | Checksum of the planted trouble |
| `exam.runs[].trouble.opened.salt`, `exam.runs[].trouble.opened.texts` | After the delivery: the trouble itself, and the random text with which its checksum can be worked out again |
| `exam.runs[].startedAt`, `exam.runs[].base` | When it began, and the commit from which the product was built, or `null` |
| `exam.runs[].endedAt`, `exam.runs[].commit`, `exam.runs[].address` | When the product was delivered, its commit and its address |
| `exam.runs[].leaks` | Where the hidden tests were seen. Empty if nowhere, `null` before the search |
| `exam.runs[].hidden[].id`, `exam.runs[].hidden[].must`, `exam.runs[].hidden[].result` | `test-1` and so on, without the real name, and `passed`, `failed` or `not_run`. `exam.runs[].hidden` lists them |
| `exam.runs[].interventions[].what`, `exam.runs[].interventions[].avoidable` | Where a person stepped in. `exam.runs[].interventions` is `null` until it is recorded |
| `exam.runs[].usage` | What the build used |
| `exam.runs[].results[].line`, `exam.runs[].results[].holds` | A line, and `yes` or `no`. `exam.runs[].results` lists those that have a value |
| `exam.runs[].results[].value`, `exam.runs[].results[].source`, `exam.runs[].results[].at` | Its value, where that comes from, and when it was recorded |
| `exam.runs[].judge.name`, `exam.runs[].judge.kind` | Who judged, and whether that is a `person` or an `agent` |
| `exam.runs[].judge.accepts`, `exam.runs[].judge.reasons`, `exam.runs[].judge.at` | The word of the judge, why, and when |
| `exam.runs[].state`, `exam.runs[].decidedAt` | `running`, `open`, `passed`, `failed` or `void`, and since when it is decided |

## A workflow, `workflows/<id>.json`
Shipped with the release: the steps of a package, of a repair and of an objective. It is data and no language, and a project does not write one.

| Field | Meaning |
|---|---|
| `workflow.schemaVersion` | 1 |
| `workflow.id` | Name, the same as that of the file |
| `workflow.trigger.type` | What begins it: `controller`, `objective`, `failure` or `product` |
| `workflow.steps` | The steps in their order |
| `workflow.steps[].id` | Name of the step, used once |
| `workflow.steps[].kind` | `session`, `check`, `gate` (goes on only if its conditions hold), `decide` (a person) or `each` (repeats another workflow) |
| `workflow.steps[].when` | Conditions that must all hold: `fact:<name>`, `class:<class>`, `result:<step>=passed`, `failed` or `not_run`, or `outside-mandate`. Nothing else is accepted. Without them, a step that is no gate is left out |
| `workflow.steps[].session`, `workflow.steps[].skill`, `workflow.steps[].task` | Which kind of session, with which skill, and a special task |
| `workflow.steps[].stage` | Of a check: `fast`, `all` or `journey` |
| `workflow.steps[].question` | Of a decision: `contract-and-plan`, `milestone`, `product-questions` or `product-plan` |
| `workflow.steps[].of`, `workflow.steps[].run` | Of a repetition: over `packages` or `phases`, and which workflow |
| `workflow.steps[].then` | Of a gate: `integrate` |
| `workflow.onFailure` | Always `classes`: no workflow has rules of its own for failures |

## Goals of the owner, `.wizzed/goals.json`
Optional. Valid on the target branch.

| Field | Meaning |
|---|---|
| `goals.schemaVersion` | 1 |
| `goals.goals` | The goals |
| `goals.goals[].id`, `goals.goals[].words` | Its name, and the owner's words |
| `goals.goals[].measure` | How one would see that it was reached. Can be left out |
| `goals.goals[].lookAgain` | The day to look at the measure. Can be left out. Nothing reads it yet |

## An interface contract, `contracts/<name>.json`
What two or more components of a project rely on. It is not an objective contract. A file in `contracts/` without `schemaVersion` is taken for another file of the project, with a warning.

| Field | Meaning |
|---|---|
| `interface.schemaVersion` | 1 |
| `interface.name`, `interface.version` | Its name, the same as that of the file, and a version such as `1.2` |
| `interface.owner`, `interface.users` | The component that offers it, and those that use it |
| `interface.kind` | What it is, in your own words |
| `interface.definition` | The file that describes it exactly |
| `interface.examples` | At least one example |
| `interface.examples[].what`, `interface.examples[].file` | What it shows, and its file |
| `interface.failures` | At least one case in which it must fail |
| `interface.failures[].what`, `interface.failures[].expected` | The case, and what must happen |
| `interface.failures[].file` | Its file. Can be left out |
| `interface.tests` | One test for the owner and one for each user |
| `interface.tests[].component`, `interface.tests[].check` | Whose side it is, and the check of the profile that proves it. This check must run when the contract, its definition or an example changes |
| `interface.breaking` | Which changes would break a user |

## What a project takes in, `.wizzed/intake.json`
Read from the target branch only. [Decision 11](../adr/0011-what-comes-in.md) has a recipe for each package manager.

| Field | Meaning |
|---|---|
| `intake.schemaVersion` | 1 |
| `intake.waitDays` | How many days old a new version must be. 0 = no waiting |
| `intake.managers` | The package managers of the project |
| `intake.managers[].name` | Its name, such as `npm` |
| `intake.managers[].probe`, `intake.managers[].match` | A command that shows its waiting time, and a pattern for a line of the answer |
| `intake.managers[].scripts.probe`, `intake.managers[].scripts.match` | The same for its rule about install scripts. Can be left out |
| `intake.scriptsAllowed` | Names of parts that may run a script when they are installed |
| `intake.licencesAllowed` | Permitted licences by their SPDX names. Of `A OR B` one is enough, of `A AND B` both are needed |
| `intake.exceptions` | What the owner accepts although something stands against it |
| `intake.exceptions[].part`, `intake.exceptions[].version` | Exactly this part in this version |
| `intake.exceptions[].reason`, `intake.exceptions[].until` | Why, and the last day |

## Known findings, `.wizzed/known-findings.json`
Read from the target branch only. `wz` proposes entries and never adds one. [Decision 31](../adr/0031-known-findings.md) says when a finding is the same one.

| Field | Meaning |
|---|---|
| `known-findings.schemaVersion` | 1 |
| `known-findings.entries` | The findings that the owner leaves for now. Can be empty |
| `known-findings.entries[].id` | A short name of its own |
| `known-findings.entries[].source` | `dependencies`, `secrets` or `security`, the security pass |
| `known-findings.entries[].key` | What it is, as `wz` proposes it: weakness, part and list; or rule, path and fingerprint of the lines; or path and fingerprint of the line. It never holds a secret |
| `known-findings.entries[].severity` | `critical`, `major` or `minor`. If the finding is more severe, it blocks |
| `known-findings.entries[].reason` | Why it can wait |
| `known-findings.entries[].until` | The last day on which it is known |
| `known-findings.entries[].secretReplacedAt` | The day on which the secret was exchanged, otherwise `null`. An entry for a secret needs it, unless it is a false alarm |
| `known-findings.entries[].falseAlarm` | Optional, only for `secrets`: `true` if the text is no secret at all |
| `known-findings.entries[].claim`, `known-findings.entries[].entry` | Only for `security`, and needed there: what is wrong, and who gets in and where |

## Copied components, `third-party.json`
In the root of the project. One entry for each component that was copied into it.

| Field | Meaning |
|---|---|
| `third-party.schemaVersion` | 1 |
| `third-party.parts` | The components |
| `third-party.parts[].name` | Its name |
| `third-party.parts[].source`, `third-party.parts[].version`, `third-party.parts[].licence` | Its address with `https`, its version or commit, its licence. `null` = not known, which is a finding |
| `third-party.parts[].paths` | Patterns of its files |
| `third-party.parts[].date` | The day it was copied |

## Device settings, `config.json`
In `.wizzed` in the user profile. It holds no secret. Without the file the name of the computer is used.

| Field | Meaning |
|---|---|
| `config.schemaVersion` | 1 |
| `config.device` | Name of this device |
| `config.projects[].project`, `config.projects[].path` | A project on this device, and the whole path of its folder. `wz state --all` shows these projects |
| `config.projects[].secondVendor` | Optional. `true`: a change of this project may go to an agent of another maker for review, and such an agent may judge its [exam](#an-exam-examjson). Without it: no |
| `config.coordination.repository` | Address of the repository that several devices share. Without it claims hold only on this device. No password in it |
| `config.budget.weeklySharePercent` | How much of the weekly limit of your plan the sessions of `wz` may use before none starts by itself any more, in percent of the whole limit. There is no default: without it only runs that you start are possible. It does not limit those, but they count for it |
| `config.budget.ownerSharePercent` | Optional. How much of the weekly limit stays free for what you start yourself. Without it 20 |
| `config.budget.coreFocus` | Optional. The one project whose sessions start by themselves. Without it none do. `wz profile --budget --focus` writes it |
| `config.budget.untilConsumed` | Optional. Your word that one project goes on up to the fixed limits. `wz profile --budget --until-consumed` writes it |
| `config.budget.untilConsumed.project`, `config.budget.untilConsumed.agent` | For which project, and for the plan of which agent |
| `config.budget.untilConsumed.until` | The weekly reset at which it ends. It holds only while the maker of the agent names this reset |
| `config.agents.order` | Which agent is taken first |
| `config.agents.table` | Rows that replace the first choice of model |
| `config.agents.table[].step`, `config.agents.table[].class` | The step: `plan`, `understand`, `build`, `review`, `diagnose`, `accept` or `exam`. With a class only for changes of this class |
| `config.agents.table[].agent`, `config.agents.table[].model` | Who does it: the agent, and the model under the name that the agent knows |

## The bans of the owner, `bans.json`
In `.wizzed` in the user profile, beside the device settings. What no agent may do on this device. It counts only as you accepted it, letter by letter. [How to](../use.md#say-what-no-agent-may-do)

| Field | Meaning |
|---|---|
| `bans.schemaVersion` | 1 |
| `bans.version` | A number that rises with each change |
| `bans.bans` | The list. It may be empty |
| `bans.bans[].id` | Name of the ban, once in the file |
| `bans.bans[].kind` | `command`: may not run. `read`: may not be read. `change`: may not be written or changed |
| `bans.bans[].words` | Only for `command`: the words with which it begins, one by one. More words behind them are forbidden too. `*` stands for any text |
| `bans.bans[].paths` | Only for `read` and `change`: whole paths with `/`, beginning with `~/`, `/`, a drive such as `C:/`, or `**/` for any folder. `*` stands for a part of a name, `**` for any folders |
| `bans.bans[].why` | Why. For people |

### Your yes to the bans
In `records/bans/`, one file for each yes, written only by `wz profile --bans`. The newest one counts.

| Field | Meaning |
|---|---|
| `bans-yes.schemaVersion` | 1 |
| `bans-yes.version` | The version that was accepted |
| `bans-yes.sha256` | Checksum of the accepted text |
| `bans-yes.by` | `owner` |
| `bans-yes.at` | When |
| `bans-yes.secondsOnPage` | How long the question was on the screen |
| `bans-yes.text` | The accepted text itself, so that it can be put back |

## The answer of every command
With `--json`.

| Field | Meaning |
|---|---|
| `envelope.schemaVersion` | 1 |
| `envelope.command` | The command that answers |
| `envelope.ok` | `true` only with exit code 0 |
| `envelope.exitCode` | The [exit code](codes.md#exit-codes) |
| `envelope.data` | What the command found. It depends on the command |
| `envelope.warnings[].code`, `envelope.warnings[].message`, `envelope.warnings[].hint` | A warning: its [code](codes.md), a text, and what to do or `null` |
| `envelope.errors[].code`, `envelope.errors[].message`, `envelope.errors[].hint` | An error in the same form |

## Evidence
In `records/evidence/<project>/<package>/`, one file per result. Only `wz` writes it.

| Field | Meaning |
|---|---|
| `evidence.schemaVersion` | 1 |
| `evidence.project`, `evidence.package` | What it belongs to |
| `evidence.commit`, `evidence.profileCommit` | The commit that was checked, and the one that the profile came from |
| `evidence.claimId` | The claim under which it was written |
| `evidence.check`, `evidence.purpose`, `evidence.stage` | The check, as in the profile |
| `evidence.result` | `passed`, `failed` or `not_run` |
| `evidence.reason` | Why it did not run, `timeout`, or `null` |
| `evidence.known` | How many entries of the list of known findings the scan used |
| `evidence.knownFindings` | Only if there are any: these entries |
| `evidence.knownFindings[].id`, `evidence.knownFindings[].until` | The entry and its last day. After the first of these days the evidence no longer counts |
| `evidence.knownEnded` | Only if there are any: how many entries it met whose last day was over |
| `evidence.newTestsOnOldCode` | What new and changed tests did on the code from before the change: `failed` is good, `passed` means that they do not show the change, `not_run`, or `null` without such tests |
| `evidence.exitCode` | How the program of the check ended, or `null` |
| `evidence.durationMs` | How long it took |
| `evidence.where.device`, `evidence.where.os`, `evidence.where.ci` | Where it ran, and whether that was the CI |
| `evidence.agent`, `evidence.model` | Who worked |
| `evidence.logSha256`, `evidence.logPlace` | Checksum of the log, and where the log is |
| `evidence.fingerprint` | Only for a check that failed: name of the check and the first lines about an error, without numbers and paths, as a short checksum. The same failure has the same one at another commit |
| `evidence.ranIn` | `clean_copy` or `worktree`. Only the first can make a commit ready |
| `evidence.repeated` | The check of a finished package ran again at a later commit |
| `evidence.dataAt` | How old the data on known weaknesses was. Only in the evidence of `wz.weaknesses` |
| `evidence.pictures` | Pictures and recordings that the check took from the started product |
| `evidence.pictures[].kind`, `evidence.pictures[].name`, `evidence.pictures[].sha256` | `screenshot` or `recording`, its path in the copy, and its checksum. The file itself stays on the device |
| `evidence.parts` | What the change takes in. Only in the evidence of `wz.intake` |
| `evidence.parts[].kind`, `evidence.parts[].name`, `evidence.parts[].version` | The part. The kind is its registry, `copied` or `unknown` |
| `evidence.parts[].source`, `evidence.parts[].licence`, `evidence.parts[].publishedAt` | Where it comes from, its licence and its date, or `null` if not known |
| `evidence.parts[].exception` | The reason of the owner's exception, if one was needed |

## Claim
In `state/claims/<project>/<package>.json`. With a coordination repository also as `claim.json` on its branch `claims/<project>/<package>`, and that one decides.

| Field | Meaning |
|---|---|
| `claim.schemaVersion` | 1 |
| `claim.project`, `claim.package` | What is held |
| `claim.claimId` | Name of this claim, by chance |
| `claim.device`, `claim.agent`, `claim.session` | Who holds it |
| `claim.branch` | The branch of the work |
| `claim.claimedAt` | When. For people only, nothing is decided by it |
| `claim.renewal`, `claim.renewedAt` | With a coordination repository: how often and when the holder renewed it |
| `claim.takenOverFrom` | The `claimId` that this claim replaced, or null |
| `claim.process` | Process number of the session |

## Journal
In `state/journal/<project>/`, one line per entry. It says what `wz` did, not what is true now.

| Field | Meaning |
|---|---|
| `journal.schemaVersion` | 1 |
| `journal.seq`, `journal.prev` | Number of the entry, and checksum of the line before |
| `journal.at` | When |
| `journal.project`, `journal.objective`, `journal.package` | What it belongs to |
| `journal.action` | `claim`, `release`, `recover`, `check`, `answer`, `reason`, `session-start`, `worktree`, `prepare`, `push`, `record`, `checkpoint`, `activity`, `stop`, `severe`, `restart`, or for the branch of an objective `objective`, `objective-begin` or `objective-conflict`. `stop` says why a run ended or did not begin. `severe` stops the project until a `restart`; `wz profile --gaps` reads it as a severe error in the component that `result` names, or in all |
| `journal.key` | What exactly was done, so that it is not done twice |
| `journal.phase` | `intent` before the action, `result` after it, `note` for everything else |
| `journal.session`, `journal.process` | Who did it |
| `journal.commit` | The commit it concerns, or `null` |
| `journal.result`, `journal.exitCode` | How it ended. For `record`: what a session was told, as a list without the words, what comes next after a [handoff](#handoff), or, with a key that begins with `change@`, why a session was changed, or, with a key that begins with `failure@`, what failed: its class from F1 to F4, what followed, the fingerprints of the failure, where the logs lie, and the diagnosis. A key that begins with `settings@` says that the person was told about changed settings of Git. For `checkpoint`: its commit, or which ones were removed. A key that begins with `cannot-go-on@` says that the agent could not go on in that session. For `message`: `written`, `sent` or `arrived`, in which way and to which session, and the checksum of the text, never the text. For `session-start`: which step it is, with whose conversation it goes on (`goesOn`), whether it began, how the session ended, the version of `wz`, in `bans` the version and checksum of the [bans](#the-bans-of-the-owner-bansjson) that held, and in `had` the skills, packs and lessons of its task. For `activity`: see below. For `objective`: how `wz` moved the branch, from which commit, and why |
| `journal.usage` | After a session: the [usage reading](#usage-reading). Otherwise `null` |

**What a session did** stands in the note `activity`. What the agent does not report is `unavailable`. No conversation, no output and no command line stands there.

| Field of `journal.result` | Meaning |
|---|---|
| `files` | Path, and `created`, `changed` or `deleted`. From Git, not from the agent. At most 200; `filesMore` counts the rest |
| `unconfirmed` | What the agent says it wrote and Git does not show: taken back, ignored, or outside of the worktree |
| `programs` | The name of each program, the check of the profile that it was, or `null`, and its exit code. A name that is not on the search path is `other` |
| `refused`, `compactions` | How many actions were refused, and how often the agent shortened its conversation |
| `contextPercent` | How full the context was at the end |

## Handoff
`records/handoff/<project>/<package>.md`, for people. `wz run` writes it at the end of every run from Git, evidence and journal, also if the session ended early: goal, done with evidence, remaining, next actions, decisions, traps, then branch, commit, claim and the state. `State: finished` stands there only after a final check that passed.

A session can hand something on with a line in a commit message that begins with `Decision:`, `Trap:` or `Failed:`. `Decision (topic):` takes the place of an earlier one with the same topic. Decisions on the target branch reach a session if their commit changed files of its package. If the package itself is wrong, the session builds nothing and leaves a line that begins with `Deviation:`. With a kind in brackets this line is a [record](#register-of-deviations-wizzedobjectivesiddeviationsjson) instead, and the work goes on. The next packet and the handoff show all four. A line that begins with `Needs the owner (<reason>: <fact>):` names what only you can decide, and stops the run. In an objective it becomes a card only if the reason is one of the six and fits its fact. Otherwise the next session decides it and records an assumption.

## Checkpoint
A commit under `refs/wizzed/checkpoint/<project>/<package>/<claim ID>` with the files of a worktree, without ignored ones. Its first parent is the commit on which they lay, the second one the checkpoint before.

## Decision
In `.wizzed/records/decisions/<project>/`, one file for each decision. Records are only added; the last one about a commit counts. `wz review --decide` writes those about a change. The name of such a file ends with a checksum, so a record that was changed later is refused.

| Field | Meaning |
|---|---|
| `decision.schemaVersion` | 1 |
| `decision.type` | What was decided: `change`, `contract`, `mandate`, `milestone`, `level`, `plan`, `policy`, `release` or `lesson`. `wz` writes `change`, `level`, `mandate` and `milestone`, and also reads `contract` and `plan` |
| `decision.project` | Name of the project |
| `decision.package`, `decision.class` | The package and its class. `null` is possible except for `change` |
| `decision.commit` | The commit that the owner saw |
| `decision.decision` | `accept`, `return` or `reject` |
| `decision.by` | Who decided. It counts only with `owner` |
| `decision.qualifiedReviewer` | Who with the necessary knowledge looked at it, or `null`. Never `null` if something `protected` was accepted |
| `decision.reason` | Why, may be empty |
| `decision.at` | When, by universal time |
| `decision.secondsOnPage` | How long the page was open, or `null` |
| `decision.details` | More for this type. For `contract`, `objective` names the objective. For `change`: `target`, `base` and `branch` say where it stood, `warnings` and `findings` count what the page showed, and `files` holds checksums of the change of each file, so that it is recognised after a squash merge too. For `level`: `pack` or `component`, the levels `from` and `to`, the `range` of versions of the pack, and the `proof`. For `return` and `reject`, `reason` holds the reason from the list; `decision.reason` keeps the text as it was given |

Lines written by hand before this command existed lie in `.wizzed/records/approvals/<project>.jsonl`. `wz state` reads them where they are. Each needs `at`, `commit`, `decision` and `by`.

## Record of a step under a commission
In `records/steps/<project>/`, one file for each step that `wz` took because a signed commission allows it. It is no decision, only ever added, and its name ends with a checksum. No session can write one.

| Field | Meaning |
|---|---|
| `step.schemaVersion` | 1 |
| `step.kind` | `contract`: a contract was made. `plan`: the product plan was accepted. `milestone`: a milestone was accepted |
| `step.project` | Name of the project |
| `step.allowedBy` | The commission |
| `step.signature` | The commit of the commission that the owner said yes to |
| `step.commit` | The commit of the contract, the plan or the milestone |
| `step.class` | Of a milestone: the highest class in it |
| `step.at` | When, by universal time |
| `step.details` | Of a contract its checksum. Of a plan the checksum of its words, its page, and `openDecisions`: what only the owner can still decide. Of a milestone the same as in a decision about it, also the page as it was, and `notJudged`: the items that only a person can judge and nobody has judged yet |
| `step.details.objective` | The objective. A plan has none |

## Record of a milestone
One file under `records/milestones/<project>/<objective>/` for each last look at a milestone, written by `wz run --objective`. It is only ever added. The page of the milestone is made from it.

| Field | Meaning |
|---|---|
| `milestone.schemaVersion` | 1 |
| `milestone.project`, `milestone.objective`, `milestone.milestone` | What was looked at |
| `milestone.at`, `milestone.commit` | When, and which commit of the branch of the objective |
| `milestone.base`, `milestone.target` | The commit it is compared with, and the commit of the target branch at that time |
| `milestone.class`, `milestone.packages` | The class of the whole change, and the packages that are in it |
| `milestone.offered`, `milestone.branch` | Whether it was offered to the owner, and the branch that was made for it, or `null` |
| `milestone.checks[].check`, `milestone.checks[].result`, `milestone.checks[].message` | Every check with its result. `milestone.checks` lists them |
| `milestone.hidden[].id`, `milestone.hidden[].item`, `milestone.hidden[].result` | The hidden checks: name, item and result. `milestone.hidden` is empty if there are none, or if another check failed before |
| `milestone.started` | Whether the accept session could start the product |
| `milestone.acceptance[].id`, `milestone.acceptance[].proof` | An item of the contract that this milestone covers, and how the contract wants it proven. `milestone.acceptance` lists them |
| `milestone.acceptance[].met` | `yes`, `no` or `unproven`: what counts after the session, the checks and the hidden checks |
| `milestone.acceptance[].why`, `milestone.acceptance[].how` | The reason, and what the session did to see it, or `null` |
| `milestone.criteria[].package`, `milestone.criteria[].id`, `milestone.criteria[].proof` | Every criterion of every package that is in, also one that was proven before. `milestone.criteria` lists them. Older records have none |
| `milestone.criteria[].result` | `passed`, `failed` or `not_run`: what its check said at exactly this commit. `not_repeated`: only a session or a person can see it |
| `milestone.documents.missing[].component`, `milestone.documents.missing[].kind` | Documentation that a component of this milestone does not have. `milestone.documents.missing` lists it |
| `milestone.documents.untouched[].component`, `milestone.documents.untouched[].kind` | The same for components that it did not change. That stops nothing. `milestone.documents.untouched` lists it |
| `milestone.documents.leftOut[].component`, `milestone.documents.leftOut[].kind`, `milestone.documents.leftOut[].reason` | What the profile leaves out, and why. `milestone.documents.leftOut` lists it |
| `milestone.documents.journeys[].journey`, `milestone.documents.journeys[].message` | Journeys that no document explains. `milestone.documents.journeys` lists them |
| `milestone.journeys[].id`, `milestone.journeys[].title`, `milestone.journeys[].user`, `milestone.journeys[].check` | A journey of the product, whose it is, and the check that runs it, or `null`. `milestone.journeys` lists all of them, first those that did not run |
| `milestone.journeys[].result`, `milestone.journeys[].message` | `passed`, `failed` or `not_run`, and what the check said |
| `milestone.journeys[].fresh`, `milestone.journeys[].replaced` | Whether this milestone brings or changes it, and which outside services had a test version |
| `milestone.journeys[].pictures[].kind`, `milestone.journeys[].pictures[].name`, `milestone.journeys[].pictures[].sha256` | What its check recorded. `milestone.journeys[].pictures` lists it |
| `milestone.uncovered[].name`, `milestone.uncovered[].message` | What is on no journey and stands under no gap. That stops nothing. `milestone.uncovered` lists it |
| `milestone.asUser`, `milestone.following` | What the session said that used the product as a user, and the one that followed the documents. Missing if none was asked |
| `milestone.asUser.started`, `milestone.following.started` | Whether it could start the product |
| `milestone.asUser.walks[].id`, `milestone.following.walks[].id`, `milestone.asUser.walks[].reached`, `milestone.following.walks[].reached`, `milestone.asUser.walks[].why`, `milestone.following.walks[].why` | A journey or a document, whether its end was reached (`yes`, `no` or `unproven`), and what was seen there. `milestone.asUser.walks`, `milestone.following.walks` list them |
| `milestone.asUser.findings[].walk`, `milestone.following.findings[].walk`, `milestone.asUser.findings[].kind`, `milestone.following.findings[].kind` | On which way something was found, and whether it is a `defect`, which becomes a package, or a matter of `taste`, which the page shows. `milestone.asUser.findings`, `milestone.following.findings` list them |
| `milestone.asUser.findings[].what`, `milestone.following.findings[].what`, `milestone.asUser.findings[].repeat`, `milestone.following.findings[].repeat`, `milestone.asUser.findings[].seen`, `milestone.following.findings[].seen` | What is wrong, every step to see it again, and what came back |
| `milestone.asUser.findings[].picture.kind`, `milestone.following.findings[].picture.kind`, `milestone.asUser.findings[].picture.name`, `milestone.following.findings[].picture.name`, `milestone.asUser.findings[].picture.sha256`, `milestone.following.findings[].picture.sha256` | Its picture. `milestone.asUser.findings[].picture`, `milestone.following.findings[].picture` can be `null` |
| `milestone.asUser.notChecked`, `milestone.following.notChecked` | What it left out |
| `milestone.asUser.by.session`, `milestone.following.by.session`, `milestone.asUser.by.agent`, `milestone.following.by.agent`, `milestone.asUser.by.model`, `milestone.following.by.model`, `milestone.asUser.by.sameVendor`, `milestone.following.by.sameVendor` | Who it was. `milestone.asUser.by`, `milestone.following.by` hold it |
| `milestone.problems[].kind`, `milestone.problems[].id`, `milestone.problems[].message` | What had to be repaired: `check`, `criterion` (one of a package does not hold any more), `item`, `stand-in`, `document`, `journey` (no document explains it), `use` (a user does not get through) or `guide` (a document is wrong). `milestone.problems` is empty if it was offered |
| `milestone.warnings[].code`, `milestone.warnings[].message` | What the owner should know. `milestone.warnings` lists it |
| `milestone.notChecked` | What the accept session left out |
| `milestone.session.session`, `milestone.session.agent`, `milestone.session.model`, `milestone.session.sameVendor` | Who accepted, and whether the author comes from the same maker. `null` if no session was asked |

## Outcome
`records/outcomes/<project>.jsonl`: what became of each decided package, one line each. Only `wz` writes it, and only adds. The last line with an `id` counts. It is worked out from the other records, so it can be deleted and made again. What nobody knows is `unavailable`, never 0.

| Field | Meaning |
|---|---|
| `outcome.schemaVersion` | 1 |
| `outcome.id`, `outcome.project`, `outcome.package` | `o-` and the name of the package, the project, the package |
| `outcome.at` | When the last thing happened that this line holds: the decision, or the later change |
| `outcome.commit`, `outcome.class`, `outcome.decision` | The commit of the last decision, the class of the change, and `accept`, `return` or `reject` |
| `outcome.feedback` | `explicit`: the owner answered. `observed`: the owner also changed the accepted work |
| `outcome.decisions[].at`, `outcome.decisions[].commit`, `outcome.decisions[].decision` | Every decision about this package, the oldest first |
| `outcome.decisions[].reason`, `outcome.decisions[].words` | The reason from the list, `null` for `accept`, and the owner's own words, or `null` |
| `outcome.attempts`, `outcome.repairs` | How many sessions built, without planned changes of session, limits of the plan and sessions that never began because the agent could not go on; and how many of these followed a failed final check or a failed review |
| `outcome.failures[].class` | `F1`: from outside, such as a limit of the plan. `F2`: the session failed or was cut off. `F3`: a check failed, or a critical or major finding, also one that a security pass left as `hypothesis`. `F4` to `F7` are not used yet |
| `outcome.failures[].what`, `outcome.failures[].fingerprint`, `outcome.failures[].commit` | `session`, `review` or the name of the check; its fingerprint; and the commit |
| `outcome.failures[].at`, `outcome.failures[].repaired` | Only for `F3`, and optional: when it failed, and the first commit after it that passed |
| `outcome.failures[].cause.path`, `outcome.failures[].cause.line`, `outcome.failures[].cause.text` | The cause that a diagnose session proved, with its place. Without such a session `outcome.failures[].cause` is missing |
| `outcome.failures[].cause.command`, `outcome.failures[].cause.evidence`, `outcome.failures[].cause.approach` | The command that showed it, what it printed, and the repair that the session proposed |
| `outcome.failures[].cause.lesson.text`, `outcome.failures[].cause.lesson.notWhen`, `outcome.failures[].cause.lesson.form` | What the session proposes to learn from it, where that does not apply, and in which form. Optional |
| `outcome.findings` | Confirmed findings of all reviews, each once. A `hypothesis` stands only under `failures`. `unavailable` without a review |
| `outcome.findings[].severity`, `outcome.findings[].path`, `outcome.findings[].claim` | As in the review |
| `outcome.findings[].fingerprint`, `outcome.findings[].commit` | Its fingerprint, and the commit at which it was found first |
| `outcome.refused` | How many actions were refused in all sessions |
| `outcome.tokens.input`, `outcome.tokens.output`, `outcome.tokens.cacheRead`, `outcome.tokens.cacheWrite` | What all sessions used together |
| `outcome.sessions[].id`, `outcome.sessions[].step`, `outcome.sessions[].outcome` | Each session, `build` or `review`, and how it ended. `cut_off`: its `wz` ended before it did |
| `outcome.sessions[].agent`, `outcome.sessions[].agentVersion`, `outcome.sessions[].model`, `outcome.sessions[].wizzed` | Who worked, and the version of `wz` that started it |
| `outcome.sessions[].skills[].name`, `outcome.sessions[].skills[].version`, `outcome.sessions[].skills[].sha256` | The skills that its task held, each with its version or checksum |
| `outcome.sessions[].packs[].name`, `outcome.sessions[].packs[].version`, `outcome.sessions[].packs[].sha256` | The packs that its task held, each with its version or checksum |
| `outcome.sessions[].lessons[].name`, `outcome.sessions[].lessons[].version`, `outcome.sessions[].lessons[].sha256` | The lessons that its task held, each with its version or checksum |
| `outcome.sessions[].refused` | How many actions were refused in this session |
| `outcome.sessions[].tokens.input`, `outcome.sessions[].tokens.output`, `outcome.sessions[].tokens.cacheRead`, `outcome.sessions[].tokens.cacheWrite` | What this session used |
| `outcome.observed[].commit`, `outcome.observed[].at` | A later commit on the target branch that changed the accepted work |
| `outcome.observed[].from` | The commit to compare it with, or `null` for a merge, which Git itself shows |
| `outcome.observed[].files[].path`, `outcome.observed[].files[].added`, `outcome.observed[].files[].removed` | What changed, in lines. `null` if the file has none |

## Lesson
`records/lessons/<project>.jsonl`: what was learned from a package, one line for each state. Only `wz` writes it, and only adds. The last line with an `id` counts. Unlike the outcomes it cannot be made again. No session receives its text: a lesson works only through its form.

| Field | Meaning |
|---|---|
| `lesson.schemaVersion` | 1 |
| `lesson.id`, `lesson.project`, `lesson.package`, `lesson.at` | `l-` and a number, the project, the package it comes from, and when this line was written |
| `lesson.status` | `candidate`: a cause is proven, a form is not. `trial`: the form is proven. `active`: the owner accepted the change with the form, and it is on the target branch. `retired` and `refused` are not used yet |
| `lesson.trigger` | Why it was looked for: `returned` (the owner did not accept at first), `escaped` (accepted work was changed later), `same-failure`, `solved-late` (two repairs, or a diagnosis was needed) or `went-better` (right at once, where that is rare). `decision-failed` is not used yet |
| `lesson.lesson`, `lesson.cause`, `lesson.evidence` | What to do differently, the proven cause with its place, and the command that showed it with its output |
| `lesson.notWhen` | Where it does not apply |
| `lesson.appliesTo.steps`, `lesson.appliesTo.paths` | The steps and the files that it is about |
| `lesson.appliesTo.check`, `lesson.appliesTo.fingerprint` | The check that failed and the fingerprint of the failure, or `null` |
| `lesson.appliesTo.technology`, `lesson.appliesTo.technology[].name`, `lesson.appliesTo.technology[].range`, `lesson.appliesTo.traits` | Technologies with their versions, and traits of a project. Still empty |
| `lesson.reach` | `project`. `technology` and `process` are not used yet |
| `lesson.form`, `lesson.formRef` | `check`, `rule`, `document`, `skill`, `pack` or `none`; and the proven form, such as `check:sum`, or `null`. `component` and `hint` are not used yet |
| `lesson.outsideText` | Whether it rests on a text from outside. Always `false` so far |
| `lesson.feedback` | As in the [outcome](#outcome), or `none` if the owner's answer was not the reason |
| `lesson.replaces`, `lesson.until` | An older lesson, and a last day. Both are `null` so far |
| `lesson.states.faulty`, `lesson.states.repaired` | The commits with and without the fault, or `null` |
| `lesson.proof.at`, `lesson.proof.commit`, `lesson.proof.sha256` | When the form was proven, at which commit, and the checksum of the entry of the check or of the file. `lesson.proof` is missing for a candidate |
| `lesson.proof.quiet` | On how many accepted commits the check was quiet. `null` for another form |

## Recovery record
In `records/recovery/<project>/`. It shows what was found before a claim was given.

| Field | Meaning |
|---|---|
| `recovery.schemaVersion` | 1 |
| `recovery.project`, `recovery.package`, `recovery.claimId` | What was claimed |
| `recovery.branch`, `recovery.commit`, `recovery.target` | The branch, its commit and the commit of the target branch |
| `recovery.packageFile.target`, `recovery.packageFile.branch` | The version of the package file on both |
| `recovery.heads` | The commit of every branch |
| `recovery.uncommitted[].worktree`, `recovery.uncommitted[].files`, `recovery.uncommitted[].sha256` | Files that were not committed, where, and their checksum |
| `recovery.journal[].file`, `recovery.journal[].seq`, `recovery.journal[].sha256` | The last entry of each journal |
| `recovery.differences[].key`, `recovery.differences[].kind` | A difference: its key and what kind it is |
| `recovery.differences[].package`, `recovery.differences[].place` | What it belongs to and where it is |
| `recovery.differences[].concerns`, `recovery.differences[].answer` | Whether it concerns the claimed package, and how it was answered |
| `recovery.checkedAgain[].package`, `recovery.checkedAgain[].commit`, `recovery.checkedAgain[].proven` | A finished package whose checks ran again, at which commit, and whether it is proven |

## Usage reading
How much of the plan of an agent is used. The numbers come from the maker of the agent.

| Field | Meaning |
|---|---|
| `usage.schemaVersion` | 1 |
| `usage.status`, `usage.reason` | `ok`, or `unavailable` with the reason. What is not known is never 0 |
| `usage.windows` | The limits of the plan. Empty if they are not known |
| `usage.windows[].windowKey` | Which limit: `five-hour`, `weekly`, or the name that the maker gives it |
| `usage.windows[].usedPercent`, `usage.windows[].resetsAt` | How much is used, and when it starts again |
| `usage.session.tokens.input`, `usage.session.tokens.output`, `usage.session.tokens.cacheRead`, `usage.session.tokens.cacheWrite` | What one session used, its subagents included. Before a session `null` |
| `usage.session.usd` | Money, if the agent is paid that way. Otherwise `null` |
| `usage.source`, `usage.at` | The agent that was asked, and when |

## The manifest of an adapter, `adapters/<id>/adapter.json`
For the maintainers of Wizzed. It says how `wz` starts one agent.

| Field | Meaning |
|---|---|
| `adapter.schemaVersion` | 1 |
| `adapter.adapterId`, `adapter.adapterVersion` | Its name, the same as that of the folder, and its version |
| `adapter.vendor` | Optional. The maker of the agent, to tell whether author and reviewer have the same. Without it the name of the adapter counts |
| `adapter.contractVersion` | The version of the connection to `core/`. 2 |
| `adapter.agentVersions.min`, `adapter.agentVersions.maxTested` | The oldest version of the agent that works, and the newest one that was tried |
| `adapter.trial.version`, `adapter.trial.at` | Optional. The version of the agent with which it passed its trial, and the day. Without it no session starts, except the trial |
| `adapter.instructionFiles` | Files that this agent reads by itself in a project |
| `adapter.skillsPath`, `adapter.startSkillPath` | Where its skills lie in a project, and for all projects |
| `adapter.program`, `adapter.version` | The words that start it, and those that ask for its version |
| `adapter.headless` | Words for every session without a person |
| `adapter.readOnly`, `adapter.editing` | Words for a session that may only read, and for one that may change files |
| `adapter.goingOn` | Optional. Words for a session that goes on with a copy of an old conversation. `{session}` stands for the number of the old one |
| `adapter.talking` | Optional. Words for a session whose input stays open for messages of the owner |
| `adapter.using` | Optional. Words for a session that uses a finished product: it may start programs, but has no tool that writes files. Without it the agent cannot accept a milestone |
| `adapter.permissionFloor` | What is forbidden to every session on every device, in the words of this agent. Without it no session starts |
| `adapter.usageReader` | Words for the question about usage |
| `adapter.signInReader` | Optional. Words for the question whether somebody is signed in |
| `adapter.isolation.way` | Optional, with the whole group. The name of the isolation in `adapters/isolation/`. Without it nothing of this agent starts by itself |
| `adapter.isolation.addresses` | The addresses that a session of this agent needs |
| `adapter.isolation.addresses[].address`, `adapter.isolation.addresses[].leaves` | The address with its port, and what it leaves open |
| `adapter.isolation.signIn` | The places of its own sign-in, as they stand in `permissionFloor`. Only they may exist in the home folder of an isolated session |
| `adapter.isolation.environment` | Variables that it gets only there |
| `adapter.environment.keep`, `adapter.environment.set` | Variables that this agent also needs, and those that it gets |
| `adapter.models.strongest`, `adapter.models.strong`, `adapter.models.middle` | Its model for each strength |
| `adapter.contextWindow` | Optional. How many tokens the context of a session holds, for an agent that tells it only at the end |
| `adapter.capabilities` | What it can do, by name. `goOn` (going on in a session that was cut off), `message` and `list` (its sessions of a folder) have to be there |
| `adapter.capabilities.<name>.status`, `adapter.capabilities.<name>.note` | `supported`, `partial`, `unavailable` or `experimental`, and a remark |
| `adapter.capabilities.message.status`, `adapter.capabilities.message.note` | How a word of the owner arrives: `running` in the turn that runs, `restart` by a stop after which the session goes on, `queued` with the next session. And a remark |

## The register of agents
The answer of `wz doctor --agents --json`, in `data.agents`. It is worked out anew each time and stored nowhere. **What an agent does not tell is `unknown`,** never "no" and never zero. It never says who is signed in.

| Field | Meaning |
|---|---|
| `agent`, `installed` | Its name, and whether it is on this device |
| `version`, `versionState` | The version, and how it stands to its adapter: `tested`, `newer`, `older` or `unknown` |
| `signedIn`, `signInEnds` | Whether somebody is signed in, and until when |
| `trial` | `version` and `at` of the trial that it passed, or `null`: then it gets no session |
| `abilities` | What it can do, by name: the `status` of its manifest |
| `models` | The models that `wz` uses with it |
| `limits` | `windows` as in the reading of the [usage](#usage-reading) |
| `reasons` | Why the sign-in or the limits are `unknown` |
| `readAt` | When it was asked |

## The list of engines, `engines/engines.json`
For the maintainers of Wizzed. It is never edited by hand.

| Field | Meaning |
|---|---|
| `engines.schemaVersion` | 1 |
| `engines.engines[].id` | The purpose, such as `runtime`. A check names it as `wz:<id>` |
| `engines.engines[].name`, `engines.engines[].version`, `engines.engines[].commit` | The program, its version and the commit of its source |
| `engines.engines[].set` | The set it is installed with |
| `engines.engines[].sourceUrl` | Where its source is |
| `engines.engines[].mayBePassedOn` | Whether its licence lets others get the file from us |
| `engines.engines[].licence`, `engines.engines[].licenceFile` | The licence and its text |
| `engines.engines[].purpose` | What Wizzed uses it for |
| `engines.engines[].isolation` | Always `none` for now |
| `engines.engines[].network` | Whether it needs the network to work |
| `engines.engines[].files[].system` | The system the file is for, such as `linux-x64` |
| `engines.engines[].files[].url`, `engines.engines[].files[].redirects` | The address at the maker, and hosts it may lead on to |
| `engines.engines[].files[].path` | Where it goes in the folder of the engine |
| `engines.engines[].files[].sha256`, `engines.engines[].files[].bytes` | Checksum and size |
| `engines.engines[].files[].unpack` | `zip`, `tar.gz` or `null` |
| `engines.engines[].files[].take`, `engines.engines[].files[].omit` | Only these files of the archive under new names, or patterns of files to leave out |
| `engines.engines[].files[].licence` | The licence of this part, if it has its own |
| `engines.engines[].files[].part.ecosystem`, `engines.engines[].files[].part.name`, `engines.engines[].files[].part.version` | Its name in the database of published weaknesses |
| `engines.engines[].start` | The words that start it, per system. `{engine}` stands for its folder. `{runtime}` as the first word stands for the program that runs `wz`: such an engine is a script. `{release}` stands for the folder of the release, for a starter that Wizzed brings itself |
| `engines.engines[].sums` | One checksum over all unpacked files, per system |
| `engines.engines[].env` | Variables it gets |
| `engines.engines[].test` | A command that shows that it starts |
| `engines.engines[].releasedOn`, `engines.engines[].readOn` | When the maker released it, and when we read it |
| `engines.engines[].onlyFor` | Why the engine exists for some systems only. On the others it is not installed and not missed. Without this field a missing system is a fault |
| `engines.engines[].changesRead` | What changed since the version before |
| `engines.engines[].urgent` | Why the waiting time was skipped |

## Data of `wz`, `schema/defaults.json`
| Field | Meaning |
|---|---|
| `defaults.documentation` | The kinds of documentation, and in which of them entry points must stand |
| `defaults.proof` | The kinds of proof that are expected of every component, and the purposes of checks that prepare a copy for the tests |
| `defaults.finishedWords` | Words by which a commit message says that a package is finished |
| `defaults.exam` | The lines of an exam with their usual marks, and the days in which severe faults count |
| `defaults.ci` | Files of the usual CI systems, triggers that people outside can cause, and how agents are started |
| `defaults.intake` | What is known about package managers, words that limit a licence, names of licence files, and the months without a change after which a part that the project names itself counts as unmaintained |
| `defaults.classes` | Paths that are careful or protected in every project, places of copied components, the lists of dependencies that are looked at for known weaknesses (`dependencies`), and other files that name parts and tools (`manifests`), with the fields that count |
| `defaults.review` | For `wz review`: how many changed lines one review reads (`mostLines`), which files steer an agent (`instructions`), and the words by which a careful change gets a security pass (`security.topics`). Files that steer an agent never lie in the changed state that a reviewer sees |
| `defaults.models` | The first choice of model for each step, as a strength |
| `defaults.design` | What a design has to answer: the words under "Brings" with what each asks for, the attempts, the failures, and which values of a fact count as sensitive |
| `defaults.environment` | Names of variables that a session of an agent may see. All others are removed |
| `defaults.notUndoable` | What cannot be undone: a name, what it is, and the words by which code finds it in an assumption. An assumption that speaks of it cannot be called undoable |
| `defaults.session` | Minutes between two checkpoints, how long a session may take (`mostMinutes`) and how long it may print nothing (`silentMinutes`), the share of the context at which a session is changed, the most changes in one package, and the days after which outputs of sessions and checkpoints of decided packages are removed |
| `defaults.guard` | `readings`: how many minutes lie between two readings of the usage guard. The first row counts whose `below` is higher than the usage, in percent of the limit. `context`: sizes of the context in tokens. At `noteAt` a session is told to write down where it stands, at `handoverAt` to hand over to a new session, and again after every `repeatEvery` |
| `defaults.budget` | The limits of the two windows of a plan, what stays free for the owner, minutes between two readings during a session, minutes after which an unreadable usage ends a session, and how much is reserved for one: `first` without experience, `most` at the upper end |
| `defaults.tests` | How tests, marks that switch them off, and limits look in the usual languages and test tools |
| `defaults.isolation` | Seconds for the proof, for one step, for building a workplace and between two looks at refused connections; `refusedMost`: after how many refused attempts at one address a session ends; minutes after which a marker that was left behind is removed |

## Record of a review
One file under `records/reviews/<project>/<package>/`, written by `wz review`. It is only ever added.

| Field | Meaning |
|---|---|
| `review.schemaVersion` | 1 |
| `review.project`, `review.package`, `review.commit` | What was reviewed |
| `review.rulesCommit` | The commit of the target branch whose rules counted |
| `review.basedOn` | The commit of the first review, if this one read only what changed since then. Otherwise `null` |
| `review.claimId`, `review.at` | The claim under which it was made, and when |
| `review.kind`, `review.class` | `general` or `security`, and the class of the change |
| `review.verdict` | `pass` only without a critical or major finding that counts and without a criterion that is not met. Otherwise `fail` |
| `review.reviewer.session`, `review.reviewer.agent`, `review.reviewer.model`, `review.reviewer.sameVendor` | Who reviewed. `sameVendor` is also `true` if the author is not known |
| `review.findings` | What was found. A finding without a place or a reason stands under `notChecked` |
| `review.findings[].severity` | `critical`, `major` or `minor` |
| `review.findings[].path`, `review.findings[].line` | The place. The line can be `null` |
| `review.findings[].claim`, `review.findings[].why`, `review.findings[].suggestion` | What is wrong, the reason, and what to do |
| `review.findings[].entry`, `review.findings[].effect` | Only for the kind `security`: who gets in and where, and the harm. `null` for the kind `general` |
| `review.findings[].status` | `confirmed`, `hypothesis`, `refuted` or `known`. The last two do not count. In a security pass `hypothesis` also means that nobody tried to refute it, because it is minor |
| `review.findings[].known` | Only for the status `known`: the entry in the list of known findings |
| `review.findings[].test` | Optional, only for the kind `security`: what the second session said about a critical or major finding |
| `review.findings[].test.result`, `review.findings[].test.why` | `confirmed`, `hypothesis` or `refuted`, and the reason |
| `review.findings[].test.path`, `review.findings[].test.line` | The place that shows it. Without a place nothing counts as refuted, and both are `null` |
| `review.acceptance` | One entry for each criterion of the package |
| `review.acceptance[].id`, `review.acceptance[].proof` | The criterion and its proof, from the package |
| `review.acceptance[].visible` | Whether it is about something a user sees or does |
| `review.acceptance[].met`, `review.acceptance[].why` | `yes`, `no` or `unproven`, and the reason. A visible criterion without evidence is `unproven`, whatever the reviewer said |
| `review.acceptance[].evidence` | What proves it |
| `review.acceptance[].evidence[].kind`, `review.acceptance[].evidence[].name` | `check`, `screenshot` or `recording`, and its name |
| `review.acceptance[].evidence[].sha256`, `review.acceptance[].evidence[].place` | The checksum of the record or picture, and where it lies |
| `review.answers.asOrdered`, `review.answers.wellBuilt` | The two questions: does it do what was asked, and is it well built. The general review answers them; a security pass only points to it, and its `review.acceptance` is empty |
| `review.beyondScope[].what`, `review.beyondScope[].path` | What the change does that its package did not ask for and does not need, and the file or `null`. `review.beyondScope` is missing if there is nothing. It does not change the verdict |
| `review.deviations[].kind`, `review.deviations[].ref`, `review.deviations[].what` | What the change leaves, as in the [register](#register-of-deviations-wizzedobjectivesiddeviationsjson). `review.deviations` is missing if there is nothing. The package is merged only with a record of each |
| `review.protectedUsers[].changed`, `review.protectedUsers[].protected`, `review.protectedUsers[].steps`, `review.protectedUsers[].way` | A changed file, a protected file that uses it, over how many steps, and the files between, from the changed one on. `null` if the engine named the user but not the way. An empty list means "none seen" |
| `review.protectedUsers.result`, `review.protectedUsers.reason` | In place of the list: `not_run`, and why nobody knows |
| `review.notChecked` | What nobody looked at. In a security pass it begins with everything that the used text says it does not look at |
| `review.security` | Only for the kind `security` |
| `review.security.reasons` | Why there was a pass |
| `review.security.reasons[].rule`, `review.security.reasons[].paths` | The rule, and the files that it is about |
| `review.security.looked` | Which ways into the product the first session followed |
| `review.security.refuter` | The second session, or `null` if there was no critical or major finding |
| `review.security.refuter.session`, `review.security.refuter.agent`, `review.security.refuter.model`, `review.security.refuter.sameVendor` | As for `review.reviewer` |
