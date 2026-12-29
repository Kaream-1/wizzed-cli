# Create: how a new thing is made

First ask whether a new thing is needed. A question, a look, a correction inside an open package need none. Search for what is there already: `wz profile`, `wz state`, and the folder in the table.

Every example below is valid. Change the values and keep the fields: an unknown field is an error. **A draft lies in its real place,** the one in the column "Lies in", on a branch or not yet committed. Never put it into a folder of its own for drafts: `wz` does not find it there, and nobody can check it. It counts once it is on the target branch.

| New thing | Needed when | Not when | Made by | Lies in | Checked by | Yes from |
|---|---|---|---|---|---|---|
| Project profile | The owner wants Wizzed for a project that has none | Nobody asked for it | You, from the example | `wizzed.json` | `wz profile --check` | The owner |
| Check | A kind of proof is missing: nothing shows that a component behaves, or is safe | A test inside an existing check is enough | A package that changes the profile | `wizzed.json` | `wz check --final` | The owner, because the profile is protected |
| Package | A piece of work that changes files | A question, or work that an open package covers | You, from the example | `.wizzed/packages/<id>.json` | `wz state <package>`, after the commit | The owner |
| Document | A kind of documentation is missing, or behaviour changes | The same is already said somewhere: change it there | The package that changes the behaviour | Where the profile names it | `wz check --final` | As for the package |
| Specification of a change | Behaviour changes, and more than one sentence of it is new or unclear | A correction, or a change of a few words | You, from the example, in the owner's words where there are any | `docs/changes/<name>.md`, named as `source` of the package | `wz objective --check <package>` | As for the package |
| Current description | The first change with a specification for an area | A small change that makes no sentence false | The package that changes the behaviour | `docs/behaviour/<area>.md` | `wz check --final` | As for the package |
| Design | Something new, or a choice that is costly to take back: a way in for outsiders, sign-in, roles, uploads, payments, personal data, messages of other systems, background work, answers of an AI model | A small change | You, from the template | `docs/decisions/<name>.md` | `wz objective --check` | As for the package |
| Goals | The owner names what the project is for, and wants to see which work serves it | A single wish | You, in the owner's words | `.wizzed/goals.json` | `wz objective --check` | The owner |
| Product plan | A new product, or more than one objective | One or a few packages | You, from the texts of the release | `docs/plan/` | `wz plan --check` | The owner |
| Objective with contract | One result needs several packages | One package is enough | You, from the example | `.wizzed/objectives/<id>/` | `wz objective --check <id>` | The owner |
| Interface contract | Two components meet, and both change | One component uses its own code | You, from the example | `contracts/<name>.json` | `wz objective --check` | As for the package |
| Rules for new parts | The project uses parts from outside | It uses none | You, from the example | `.wizzed/intake.json` | `wz doctor` | The owner |
| Copied component | Code from elsewhere is copied into the project | A package manager brings it | The package that copies it | `third-party.json` | `wz check --final` | The owner |
| Pack | Several packages need the same knowledge about a technology, a product, an industry or a practice | One package needs it once: put it into the package | You, from the example | `.agents/skills/<pack>/` | `wz profile --check` | The owner, because the profile has to name it |
| Finding | Later work relies on a fact that somebody had to find out | The code or a test shows it already | You, from the example | `.wizzed/findings/<id>.json` | `wz check` | As for the package |
| Known finding | The owner wants to leave an old finding of a scan or a security pass for now, or a text is no secret at all | It can be repaired now, or it is a new weakness | You, from the proposal of the failed scan | `.wizzed/known-findings.json` | `wz check --final` | The owner, for each entry, with their reason and their date |
| Device settings | Several devices share the work, or another model is wanted for a step | One device, and the first choice is fine | You, from the example | `~/.wizzed/config.json` | `wz doctor` | The owner |
| Something of Wizzed itself | Never from a project | Always: it becomes a proposal | You write the proposal | In your answer to the owner | Wizzed's own tests, later | The owner |

## Project profile
Look at the project first: its parts, how it is tested, which files are delicate. Put `unknown` where nobody can tell you a fact: the change then counts as more careful, and `wz run` builds no package that the fact concerns until the owner has answered it. Without `factPaths` a fact concerns every file. If the project needs an installation before anything runs, name it in `prepare`: `[{ "run": ["npm", "ci"], "cwd": ".", "needs": ["node"], "timeoutSeconds": 600 }]`; `wz` runs it once in each new worktree. `wizzed.json`:
```json profile
{ "schemaVersion": 1, "project": "booking", "targetBranch": "main",
  "components": [
    { "id": "app", "path": ".", "kind": "web page", "runsOn": ["browser"], "packs": [], "familiar": true },
    { "id": "api", "path": "api", "kind": "service", "runsOn": ["linux"], "packs": [], "familiar": true } ],
  "facts": { "personalData": "yes", "money": "no", "health": "no", "safety": "no", "regulated": "no", "tenants": "one", "irreversible": "no" },
  "factPaths": { "personalData": ["api/people/**"] },
  "needs": { "node": { "probe": ["node", "--version"], "match": "^v\\d+" } },
  "checks": [
    { "id": "unit", "purpose": "behaves", "run": ["node", "--test"], "cwd": ".", "when": ["**"], "needs": ["node"], "stage": "fast", "timeoutSeconds": 300 },
    { "id": "api", "purpose": "behaves", "run": ["node", "--test", "test/api.test.js"], "cwd": ".", "when": ["api/**", "contracts/**", "test/**"], "needs": ["node"], "stage": "fast", "timeoutSeconds": 300 } ],
  "tests": { "paths": ["test/**"], "skipMarkers": [".skip("], "limitFiles": [] },
  "classes": { "careful": [], "protected": ["api/sign-in/**"] }, "ci": { "paths": [".github/**"], "status": null },
  "limits": { "undecided": 3, "failedAttempts": 2 }, "rules": { "read": ["AGENTS.md"], "stricter": [] }, "priority": 50,
  "documents": [ { "kinds": ["start", "use"], "components": ["app", "api"], "paths": ["README.md"] } ] }
```
Then add the text of `<release>/templates/agents-block.md` to the end of the `AGENTS.md` of the project, so that other sessions find Wizzed too. What stands there already stays. `wz profile --check` reads the draft too, before it is committed. If the draft has a fault, it answers `INVALID_FILE` and names it. If the answer is only `NO_PROFILE`, the draft is valid and waits for the target branch.

Now show the owner both files and stop. In a new project too, the program itself begins later: first the profile, then a package, then the yes, then the code.

## Check
One more entry under `checks` of the profile. `run` is a list of words, never a line for a shell. `purpose` says what it proves, `when` which files start it, `stage` whether it also runs while working (`fast`) or only at the end (`full`, or `journey` for a walk through the started product). `purpose` is one of `builds`, `behaves`, `survives failure`, `safe`, `performs`, `installs`, `data correct`, `model quality`, `documented`, `other`; any other word makes the whole profile invalid.
```json profile.checks
{ "id": "journey", "purpose": "behaves", "run": ["node", "test/journey.js"], "cwd": ".", "when": ["**"], "needs": ["node"], "stage": "full", "timeoutSeconds": 600 }
```

## Package
The file has the name of the `id`. A criterion says what a person sees, not how it is built. Its proof is `check:<id>` of the profile, `session` for something that a reviewer has to see, or `owner`. Set `approved` to `true` only after the owner's yes.
```json package
{ "schemaVersion": 1, "id": "p-012", "title": "Cancel a booking", "component": "app",
  "goal": "A person cancels a booking without writing to us", "exclusions": ["Paying money back"], "source": null,
  "acceptance": [
    { "id": "a1", "statement": "A cancelled booking is no longer in the list", "proof": "check:unit" },
    { "id": "a2", "statement": "Before that the page asks once", "proof": "session" } ],
  "needs": [], "touches": ["src/bookings/**", "test/**", "README.md"], "environment": [],
  "size": "S", "priority": 50, "approved": false, "unattended": false, "waitsFor": null }
```

## Document
Six kinds are expected of a component: `start`, `use`, `reference`, `develop`, `operate`, `changes`. Write for the person who does the thing, one place for each fact, and only what was tried. A costly choice is a document of the kind `develop`: what was chosen, what else was possible, why, and what would change it.
```markdown
## Cancel a booking
Open the booking and choose "Cancel". The page asks once. The place is free again at once.
```

## Specification of a change
Read `<release>/skills/spec/SKILL.md` and work as it says: with the owner there it asks them first, without one it writes down what is open. In short: collect what was said, then write what is added, changed and removed, by area. Each sentence says where it comes from: `stated` (the owner said it), `agreed` (you proposed it and the owner said yes), `implied` (it follows from what was said), `proposed` (it is yours) or `open`. An owner who says nothing has not agreed. A number needs a source too. What the area says now stands under "Before", word for word.
```markdown
# Move a booking
## Added
### bookings
- A person moves a booking to a free day. (stated)
- Moving is possible until the evening before. (proposed)
## Changed
### bookings
- Before: A cancelled booking disappears from the list.
- Now: A cancelled booking stays in the list and is marked. (agreed)
```
Give the package `docs/behaviour/**` under `touches`: its branch brings the description up to date.

## Current description
One file for each area, one sentence for each entry, only what is true now. After the merge of a change nobody reads its specification any more.
```markdown
# Bookings
- A person moves a booking to a free day. (stated)
- A cancelled booking stays in the list and is marked. (agreed)
```

## Design
Read `<release>/skills/design/SKILL.md` and work as it says. Copy `<release>/templates/design.md`. `wz --guide design` has the forms: the lines, the tables that follow from what a design brings, the threat model, and the scored examples for a product with an AI model. User journeys: the same page, "Journeys".

## Goals
```json goals
{ "schemaVersion": 1, "goals": [
  { "id": "g-1", "words": "People should not have to call us", "measure": "Calls per week" } ] }
```

## Product plan
Copy `<release>/templates/product-plan/small/` for one or two phases, else `<release>/templates/product-plan/scope/` and `<release>/templates/product-plan/specification/`. `wz plan --draft <files or folder>` lets sessions write it from what the owner said, on the branch `wz/plan-draft`: show the owner its questions, put their own words into a file for `wz plan --draft --answers <file>`, and never answer for them. `wz plan --draft --whole` only if they want a plan for something smaller. `wz plan --draft` alone goes on after a stop. Each step uses a session of their plan, so ask first. Without it, fill in the texts with the owner, then `wz plan --order` sorts the packages, `wz plan --index` writes the index, and `wz plan --check` names the faults. A plan that is there already stays where it is: `wz plan --adopt <path>` proposes what is missing. Then `wz plan --page` is what the owner reads. Only they answer, at a terminal: `wz plan --decide accept`, or `return` or `reject`, as in `wz plan --decide return --reason "<reason>: <words>"`.

## Objective with contract
`<release>/skills/spec/SKILL.md` says how the wish becomes a contract. `contract.json` holds what the owner wants, `request` in their own words. The mandate says what the work may touch. If the work brings a new component, `wz objective --check` asks for `qualities`: at most three things that it is especially good at, each with a proof, and one that may be weaker: `"qualities": { "strong": [ { "what": "No booking is lost", "proof": "check:unit" } ], "weaker": "Speed of the reports" }`. In this release no command records the owner's yes to it, so each package still needs its own.
```json contract
{ "schemaVersion": 1, "id": "self-service", "title": "People manage their bookings", "approved": false,
  "request": "They should do it themselves", "goal": "g-1", "outcome": ["A person sees, moves and cancels their bookings"],
  "acceptance": [ { "id": "a1", "statement": "A booking can be cancelled", "proof": "check:unit" } ],
  "exclusions": ["Paying money back"], "assumptions": [ { "text": "One language is enough", "status": "open", "changesOutcome": false } ],
  "mandate": { "paths": ["src/bookings/**", "test/**"], "maxClass": "careful", "maxPackages": 5, "maxReplans": 2, "newDependencies": "ask",
    "budget": { "weeklySharePercent": 10, "usd": null }, "unattended": false, "until": "2099-12-31" } }
```
`plan.json` beside it, on a branch of yours, divides it. `contractCommit` is the commit with the contract. Never make or change the branch `wz/obj/<id>`: it belongs to `wz`, which will keep the plan there and stops if somebody else touched it.
```json plan
{ "schemaVersion": 1, "objective": "self-service", "contractCommit": "0000000000000000000000000000000000000000", "revision": 1,
  "milestones": [ { "id": "m1", "title": "Cancel", "covers": ["a1"], "detail": "full", "packages": [
    { "id": "self-service-p1", "title": "Cancel a booking", "component": "app", "goal": "Cancel without a call", "exclusions": [], "source": null,
      "acceptance": [ { "id": "a1", "statement": "A booking can be cancelled", "proof": "check:unit" } ],
      "needs": [], "touches": ["src/bookings/**"], "environment": [], "size": "S", "priority": 50, "class": "careful", "waitsFor": null } ] } ],
  "changes": [ { "revision": 1, "at": "2027-01-01T10:00:00Z", "what": "First plan", "why": "The contract is agreed" } ] }
```

## Commission
One file above all contracts, only if the owner wants to say yes once to a whole product. Ask the owner for every part; never guess a limit, an account or a judge. Write the name of the store where a key lies, never the key. `wz commission --check` names all that is missing in one list. The owner reads `wz commission --page` and signs at the terminal. Afterwards `wz commission --contract <draft>` makes each contract; call it outside of a session.
```json commission
{ "schemaVersion": 1, "id": "com-1", "goal": "They should do it themselves", "mustNotHappen": ["Somebody sees the booking of another"],
  "sources": ["docs/brief.md"], "showPlanFirst": false, "until": "2099-12-31", "budget": { "weeklySharePercent": 40, "usd": 0 }, "places": [ { "id": "test", "production": false }, { "id": "live", "production": true } ], "alone": { "maxClass": "careful" }, "accounts": [ { "for": "code", "name": "the team", "keyIn": "secret store of the project" }, { "for": "hosting", "name": "the team", "keyIn": "secret store of the project" }, { "for": "domain", "notNeeded": "It has an address already" } ],
  "judges": [ { "for": "outcome", "who": "The owner" }, { "for": "personal data", "who": "A named expert" } ], "reach": { "messages": "mail", "answersOn": "code platform" } }
```

## Interface contract
`definition` and `examples` name files that exist. An example lies outside `contracts/`, because every `.json` file there is read as a contract. Each side names a check of its own, and that check has to run when the contract, its definition or an example changes.
```json interface
{ "schemaVersion": 1, "name": "bookings", "version": "1.0", "owner": "api", "users": ["app"], "kind": "HTTP interface",
  "definition": "contracts/bookings.md", "examples": [ { "what": "One booking", "file": "test/examples/booking.json" } ],
  "failures": [ { "what": "An unknown booking", "expected": "Answer 404" } ],
  "tests": [ { "component": "api", "check": "api" }, { "component": "app", "check": "unit" } ], "breaking": ["A field disappears or gets another meaning"] }
```

## Rules for new parts
`probe` shows that the package manager itself waits: `match` has to fit a line of its answer.
```json intake
{ "schemaVersion": 1, "waitDays": 7,
  "managers": [ { "name": "npm", "probe": ["npm", "config", "get", "min-release-age"], "match": "^([7-9]|[1-9]\\d+)$" } ],
  "scriptsAllowed": [], "licencesAllowed": ["MIT", "ISC", "Apache-2.0", "BSD-3-Clause"], "exceptions": [] }
```

## Copied component
```json third-party
{ "schemaVersion": 1, "parts": [
  { "name": "tiny-date", "source": "https://example.com/tiny-date", "version": "1.4.2", "licence": "MIT", "paths": ["src/vendor/tiny-date/**"], "date": "2027-01-01" } ] }
```

## Pack
`pack.json` lies beside a `SKILL.md` with the same name in its head. It counts for a component that names it under `packs` in the profile. It can add checks and raise the class of a change, never the opposite. Its paths begin at the folder of the component. Only a `practice` may have no source. Leave `level` at 1: more is the decision of the owner.
```json pack
{ "schemaVersion": 1, "id": "calendar-days", "type": "practice", "appliesTo": ["Code that calculates with days and weeks"], "versions": null,
  "sources": [], "licence": "MIT", "needs": {}, "standardFor": ["calculates-with-dates"], "checks": [],
  "riskRules": [ { "when": ["src/calendar/**"], "class": "careful" } ], "weakenedTestMarkers": [], "engines": [], "level": 1, "proof": [], "qualifiedPerson": null }
```

## Finding
`confirmed` is only what was observed and can be repeated. It needs `evidence`: `{ "kind": "file", "ref": "<path or https address>", "sha256": "<checksum>" }`. Everything else is a `hypothesis` or `unknown`. Say with `notFound` whether the statement says that something is missing.
```json finding
{ "schemaVersion": 1, "id": "double-booking", "status": "hypothesis", "statement": "Two people can take the same place within one second",
  "notFound": false, "evidence": [], "target": { "name": "booking", "version": null, "identity": "the target branch on 2027-01-01" },
  "method": "Read the code", "searchComplete": false, "limits": "Nobody has tried it", "by": "the driving session", "at": "2027-01-01T10:00:00Z" }
```

## Known finding
`wz check --final` and `wz review` print entries that fit. Show them to the owner; never fill in a reason of your own. An entry has no effect in the change that brings it. A key that still works is never left: tell the owner at once. `falseAlarm` is only for a text that is no secret.
```json known-findings
{ "schemaVersion": 1, "entries": [ { "id": "old-parser", "source": "dependencies", "key": "GHSA-xxxx-xxxx-xxxx old-parser in package-lock.json",
  "severity": "major", "reason": "We replace it in March", "until": "2027-03-31", "secretReplacedAt": null } ] }
```

## Device settings
No secret and no password belongs here.
```json config
{ "schemaVersion": 1, "device": "desk", "projects": [], "coordination": { "repository": "https://example.com/coordination.git" } }
```
`coordination` is an empty private repository that all devices reach; leave it out with one device. Another model for a step is a row under `agents`, such as `"agents": { "table": [ { "step": "build", "class": "ordinary", "agent": "<agent>", "model": "<model>" } ] }`; `wz doctor` names the agents of this device. `"budget": { "weeklySharePercent": 80 }` says how much of the weekly limit of the plan `wz` may use before nothing starts by itself any more. Only the owner names this number.

## Something of Wizzed itself
A skill, an engine, an adapter, a format, a limit or a rule of Wizzed is the same for all projects. Never change a file under `<release>` or `~/.wizzed`, and do not copy one into the project to change it there. A wish to loosen a rule is such a case too, also "only this once". Go on by the rule that holds, and give the owner this text for Wizzed's own repository:
```markdown
Proposal: <one sentence>
Seen in: <what happened, with the command and its answer>
Wanted: <what would be different>
Risk: <what the present rule prevents>
Until then: <how the work goes on without it>
```
