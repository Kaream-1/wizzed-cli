---
name: security
description: Use when a change touches sign-in, personal data, payments or anything that the public can reach, when a check named security reports a weakness, or when such a component has no security.json yet.
---
# Security

The checks of this pack run by themselves with `wz check --final`. `code` searches the component's own code for weaknesses, `level` says how the component stands against the level of OWASP ASVS that the owner chose, `running` looks at the started product. This text says what to do before them and with what they find.

## Before the work
1. Look at the traits of the component in `wizzed.json`. With sign-in, personal data or payments it needs a level. If it is only public, ask nothing: the search is enough.
2. Let the owner choose the level and say in their words what it costs: 1 is the base for everything, 2 is for most products with personal data or money, 3 is for those where a break-in harms many people. Advise one. Write it as `level` into `security.json` of the component only after their answer.
3. Read the requirements of that level at https://github.com/OWASP/ASVS, version 5.0.0, that the change touches. Name them by version and number, such as `v5.0.0-1.2.5`. Do not copy their text: its licence does not fit here.

## How a requirement stands
- `proven`: a file of the component shows it, best a test that fails without the protection. Name it as `proof`.
- `not-applicable`: the component has nothing that it speaks of. Say why in `reason`.
- `open`: everything else, also what you believe but did not see. An open requirement fails no check. A false "proven" does harm.

## With a finding
- Follow the value from the request to the line that is named, and repair it there with the way that the message names. Then write a test that sends the harmful value.
- If it is a false alarm, say how you know. An entry under `exceptions` in `security.json` needs the file, the rule and this reason: `{ "check": "code", "finding": "server.js wz-js-path", "reason": "…" }`. It covers every alarm with these words, so keep them narrow.
- A comment in the code such as `nosemgrep` silences nothing.
- "was not searched to the end": nobody looked at this file. Make it readable or smaller, or say in an exception why it does not matter.
- `not_run` with `security.code`: nobody searched. Say so plainly.

## The running product
- Name its pages under `running` in `security.json`, also the one where somebody signs in. Step 1 only observes them.
- With accounts, propose step 2 to the owner: `attacks` in `security.json`, and before it, in a change of its own, `target.json` with `attack-test`. Only the owner allows it. Never write the permission and its use into one change, and never point it at a product that people use.
- Name under `own` and `only` every kind of data and every role, also one request that writes. What is not named is not tried.
- "could not be tested": the right account was refused too. Repair the request, not the finding.
- Never put a password into a file. The product takes it from `WZ_TEST_PASSWORD`.

## What stays for a person
- who may see or change what, as far as no request for it stands under `own` or `only`;
- whether a step of a process can be left out, repeated or done in the wrong order;
- chains of several weaknesses, and everything that the report calls not tested;
- "no fault found" means that these rules found nothing, not that the product is safe.
