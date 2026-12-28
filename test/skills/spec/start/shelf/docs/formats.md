# Forms of the texts

## What a change does: `docs/changes/<id>.md`
Something new gets this text too, beside its contract: all of it stands under Added. A change of something that is there gets it beside its package.

Three headings, **Added**, **Changed** and **Removed**; leave out one that you do not need. Below each stand the areas, one level deeper. An area has the name of its file in `docs/behaviour/` without `.md`, so one word or several with hyphens, also if the file is not there yet. Below each area stands one sentence for each entry. The last bracket of a sentence is the label of its source.
```markdown
# Opening hours

## Added
### shop
- The door shows the opening hours. (stated)

## Changed
### shop
- Before: The shop opens at 9.
- Now: The shop opens at 8. (agreed)

## Removed
### garden
- The garden is open on Sunday. (stated)
```
Under Changed stand only such pairs of "Before" and "Now". Everything else that is new, also an open question, stands under Added. What stands under "Before" and "Removed" has the same words as in the description. A number outside such sentences has its source in the same line, or a mark that it is a proposal or open.

| Label | Meaning |
|---|---|
| `stated` | The owner said it |
| `agreed` | Somebody proposed it, and the owner said yes |
| `implied` | It follows from what the owner said |
| `proposed` | It is an idea, and the owner did not answer it yet |
| `open` | Somebody has to decide it |

## What the product does now: `docs/behaviour/<area>.md`
One file for each area, one sentence with its label for each entry. The package that changes the behaviour brings it up to date, not the text about the change. A new product has none yet.

## A contract, for something new: `.wizzed/objectives/<id>/contract.json`
What the owner and the builder agree on. All fields are needed, only `qualities` may be left out. `goal` is `null` here: it would be the `id` of a goal from a list of goals, and this project has none. `proof` is `session` (somebody looks), `owner` or `check:<name>`. `status` of an assumption is `open`, `confirmed` or `wrong`; `changesOutcome` says whether the result would be another one. `qualities` names what the product has to be especially good at, at most three, and what may be weaker for it. `approved` becomes `true` with the yes of the owner.
```json
{
  "schemaVersion": 1,
  "id": "opening-hours",
  "title": "The door shows when we are open",
  "approved": false,
  "request": "Nobody knows when we are open",
  "goal": null,
  "outcome": [
    "A person at the door sees when the shop is open"
  ],
  "acceptance": [
    {
      "id": "a1",
      "statement": "The hours of today stand on the door",
      "proof": "session"
    }
  ],
  "exclusions": [
    "A page on the internet"
  ],
  "assumptions": [
    {
      "text": "One language is enough",
      "status": "open",
      "changesOutcome": false
    }
  ],
  "qualities": {
    "strong": [
      {
        "what": "Readable in the dark",
        "proof": "session"
      }
    ],
    "weaker": "How it looks"
  },
  "mandate": {
    "paths": [
      "door/**"
    ],
    "maxClass": "careful",
    "maxPackages": 5,
    "maxReplans": 2,
    "newDependencies": "ask",
    "budget": {
      "weeklySharePercent": null,
      "usd": null
    },
    "unattended": false,
    "until": "2099-12-31"
  }
}
```

## A package, for a change of something that is there: `.wizzed/packages/<id>.json`
`source` names the text about the change. `touches` are the files that the work may change. `approved` becomes `true` with the yes of the owner.
```json
{
  "schemaVersion": 1,
  "id": "opening-hours",
  "title": "The shop opens earlier",
  "component": "app",
  "goal": "People can come before work",
  "exclusions": [
    "Other days"
  ],
  "source": "docs/changes/opening-hours.md",
  "acceptance": [
    {
      "id": "a1",
      "statement": "The door says 8",
      "proof": "check:unit"
    }
  ],
  "needs": [],
  "touches": [
    "src/**",
    "test/**",
    "docs/behaviour/**"
  ],
  "environment": [],
  "size": "S",
  "priority": 50,
  "approved": false,
  "unattended": false,
  "waitsFor": null
}
```
