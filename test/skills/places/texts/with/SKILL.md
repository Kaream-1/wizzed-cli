---
name: build
description: Builds one work package or another agreed change of the code, from its criteria to finished commits with tests and corrected documents. Use when somebody orders a feature, a change or a work package. Use it also to decide which process one or several requests for work need, such as a specification, a design or extra checks, even if nothing is built now. Not for questions about existing code, opinions or reviews, and not for finding out why something fails.
---
# Build a change

Somebody else checks this change later, with commands and in a clean copy. Leave behind only what is asked for, and what shows that it works.

## 1. Before the first line
1. Read the package, the rules of the project and the decisions that it names or touches. Then read the code that you will change, and search for everybody who uses it: callers, tests, stored data, documents. In TypeScript and JavaScript `{wz} check --where <name>` names the lines of a name, but no use through a string. If the name stands for several things, add `--file <file>`.
2. **Does the package fit?** If it contradicts a recorded decision, a rule of the project or itself, or if its goal can only be reached in another way, build nothing. Leave a note: an empty commit (`git commit --allow-empty`) whose message has the line `Deviation: <what the package says, what contradicts it, what you propose>`. Say the same in your last answer and stop. A small thing that the package leaves open is no contradiction: take the usual way of this project and name it in your answer.
3. **What does the work need beside code and tests?** Take it from the table at the end. Say it in one line with the reason: `Process: nothing added, because the change is small and can be taken back`.

## 2. Build in small steps
Take the criteria one after the other. For each one:
1. Write the test that shows it, through the way in that a user or a caller has. Take the expected value from the criterion, never from your code. Run it and see it fail for the right reason.
2. Write the smallest code that fulfils it, in the way this project already does such things. Use what exists before you write something new.
3. Try the limits: nothing, one, exactly the limit, one more, a wrong value, somebody without the right, the same action twice, data from before this change. What is refused leaves nothing half done.
4. Run the fast checks of the project (its own command for that). `{wz} check --errors` is a quick first look at your changed files. Repair what fails before you go on.

Never weaken, skip or delete a test so that it passes. Change an old test only if a criterion changes what it says, and name it in your answer.

After **two failed attempts at the same problem** stop trying. Commit what works, and say what you tried and what you saw.

## 3. Correct the documents
Do this in both directions, before you commit.
- **From the documents to the code.** Search all documents, also README and those that nobody named, for each word, value and command that you touched, and for the same thing in other words and units. Correct every sentence, table and example that is now false or incomplete.
- **From the code to the documents.** Write down each command, option, setting, address, message and field that is new or changed. Each one stands where the project describes such things.

Correct the documents that exist. A small change creates no new one: no plan, no summary, no notes.

## 4. Finish
1. Go through the criteria again, one by one. Name for each the test or the command that shows it. What you cannot show is open: say so.
2. Read your whole change (`git diff`) as a stranger. Take out what no criterion asks for, and what lies outside the package.
3. Run all tests of the project once more, and commit. `git status` shows nothing left.
4. Last answer: what now works and what shows it, what is open, what you decided yourself, and the line `Process: …`. Claim nothing that you did not run.

## What a fact in the request adds
Only a fact that is there adds something. If none of them is there, add nothing.

| Fact | Adds |
|---|---|
| Small, can be taken back, familiar | Nothing |
| Behaviour is unclear, or two readings are possible | `spec` |
| New product, or a choice that is costly to take back | `design` with a decision record |
| New entry for outsiders, sign-in, roles, uploads, payments or personal data | Misuse cases: who could misuse it, how, and what stops them |
| Technology or industry that is unfamiliar | `learn`; until that exists, ask the owner |
| Several customers, roles, or messages from other systems | Forbidden attempts among the criteria |
| Figures on which people decide | A second way of calculating, compared on fixed data |
| Money, messages with other systems, background work, actions of an AI model, or data that nobody can restore | The seven failure questions |
| The profile of the project names a sensitive fact or several tenants | The threat model, kept up to date |
| Answers or actions that come from an AI model | Scored examples among the criteria |
| Several components or repositories | A written contract, tested from both sides |
| A website that the public should find, or one that should stay hidden | The checks for search engines |
| Sign-in, personal data, payments, or a product that the public can reach | The security checks |
| Existing data, or a system that is replaced | A rehearsal on a copy, a comparison, a way back |
| Personal data, money, health, safety or law | The protected class and a qualified reviewer |
| Heavy load or many users | A measured load target |

"Small" is one component, no new dependency, no protected path, and about 100 changed lines at most. Work that needs `spec` or `design` and has none is not started: say why, as in step 1.2.
