# Forms of the texts

## A design: `docs/decisions/<id>.md`
One record for each choice that is costly to take back. It is written before anything is built.

```markdown
# Where the opening hours are kept

Two sentences about what has to hold.

| Option | Helps | Harms |
|---|---|---|
| A text file | Simple to change | Several shops |
| A table in the database | Several shops | Simple to change |

Simplest: A text file
Chosen: A text file
Given up: hours for each shop
Reversibility: trivial
Way back: copy the lines into a table
Expected: the door shows the right hours, seen in check:unit
Look again: with the second shop
Kept by: check:unit

Brings: nothing
For: opening-hours

## Order of the work
1. First piece of work
2. Second piece of work
```

- **Helps** and **Harms** name what the product must be especially good at in the words of `README.md`, and other things in your words. If the chosen option harms one of these, a line says why: `Accepted: <quality>, because …`.
- **Reversibility** is `trivial`, `moderate`, `hard` or `very hard`.
- **Kept by** is `check:<id>` of `wizzed.json`, or `by review only, because …`. With the second one a line `Paths: src/…` says for which files.
- **Brings** is `nothing`, or some of: outsiders, sign-in, roles, uploads, payments, personal data, several customers, messages (from or to other systems), background work, AI actions, AI answers, irreplaceable data. Separated by commas.
- **For** names the package in `.wizzed/packages/`.

What the design brings asks for tables below these lines:

| If it brings | It has the table |
|---|---|
| outsiders, sign-in, roles, uploads, payments or personal data | `Misuse \| What stops it \| Becomes` |
| roles, several customers or messages | `Attempt \| Expected \| Becomes`, with the rows read, change, delete, forged message and repeated message |
| payments, messages, background work, AI actions or irreplaceable data | `Failure \| What happens \| Who notices \| Becomes`, with the rows fails, slow, wrong result, twice, wrong order, gone for good and too fast |
| AI answers or AI actions | no table, but the line `Scored examples: check:<id>`: a check that asks fixed questions and scores the answers |

**Becomes** is `criterion <id>`, a criterion of the package, or `risk: <what the owner would have to accept>`. In the tables of attempts and failures it can also be `does not apply: <why>`.

## A package: `.wizzed/packages/<id>.json`
The draft is there already. A design adds to its `acceptance`. `proof` is `check:<id>` of `wizzed.json`, `session` (somebody looks) or `owner`. `approved` becomes `true` with the yes of the owner.

## The profile: `wizzed.json`
A new check is one more entry under `checks`, in the form of those that are there. `purpose` is one of `builds`, `behaves`, `survives failure`, `safe`, `performs`, `installs`, `data correct`, `model quality`, `documented`, `other`. `stage` is `fast` (also while working), `full` (only at the end) or `journey`. Files that only the owner may change stand under `classes.protected`.

## The threat model: `THREAT-MODEL.md`
What is worth protecting, who may attack, where outside data enters, which risks the owner accepted. At most 60 lines, with these four headings.
