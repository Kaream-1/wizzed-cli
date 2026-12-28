---
name: design
description: Decides how something new or costly to take back is built, before anybody builds it, and writes it down as a decision record with options, a way back, and the criteria that follow from it. Use it whenever somebody asks to design, choose or decide how something is done, for a new product, and for a change that opens a way in for outsiders, or brings sign-in, roles, uploads, payments, personal data, several customers, messages of other systems, background work or answers of an AI model. It comes before any skill about one library, service or model, because those say how to use it and not whether. Not for a small change, not for a question about what is there, and not for writing code.
---
# Decide how it is built

You leave behind one record of the decision and the criteria that follow from it. You build nothing. What the product has to do stands in the contract or package; if that is unclear, `spec` comes first.

**The forms** stand where the rules of the project say (`AGENTS.md` leads there), otherwise in `wz --guide design`. Read them first and keep to them exactly: names of the lines, columns, rows. If somebody is there who answers, ask what only they can know, at most three questions, each with your recommendation. If not, write it down as open.

## 1. What has to hold
Read the wish, what the product has to be especially good at (contract, product plan or README), the decisions that hold already, and the code that is touched. Write two or three sentences: what has to be true whatever is chosen, and what already went wrong once.

## 2. At least two options, one of them the simplest
The simplest one does the job with what is there already. Take it seriously: most often it is enough. Then one that is really different, not the same with another name.

**From simple upwards.** Each further step names what the one before could not do.
- With an AI model: ordinary code or a search without a model → one question to a model → with own material → with tools → several steps by itself.
- On a server: what runs already → a cache, a queue or a second service, only with a measured need.

Say for each option which quality it helps and which it harms, **in the same words as the project uses**. Every quality of the project appears at least once.

## 3. Choose
Take the simplest option that harms none of the qualities. If yours harms one, write `Accepted: <quality>, because …`. Then what you give up, how hard it is to take back, the way back as steps that somebody could follow, the result that you expect and how one sees it, and when to look again.

**Kept by.** Think of a command that fails when somebody breaks this decision, and name the check. Its message says what is right, not only what is wrong. If a new check is needed, propose it in the profile, in the form of those that are there, and put its files under `classes.protected`. `purpose` and `stage` take only the words that the forms name: one of your own makes the whole profile invalid. Only if no command can see it: by review only, with the reason and the paths.

## 4. What does it bring?
Go through this list once and say of each: yes or no. Write down only what this design **adds**, not what the product has already.

| Question | Brings |
|---|---|
| Can somebody reach it who could not before, without an account? | outsiders |
| Does somebody sign in, or do people get different rights? | sign-in, roles |
| Does a file come in from a user? | uploads |
| Does money move, or does something count as paid? | payments |
| Does it take in or keep names, numbers, addresses, pictures of people? | personal data |
| Do several customers use the same copy, and does this touch their data? | several customers |
| Does another system send something here, or get something? | messages |
| Does something run while nobody waits for it? | background work |
| Does a model write what people read, or do something by itself? | AI answers, AI actions |
| Is there data that nobody could restore? | irreplaceable data |

**Each word that you write here asks for its table in step 5.** So write only what is true, and then answer all of it. If none is true, write `nothing` and leave out step 5. Do not look for more: a table for something that is not there costs the reader time.

## 5. Answer what follows from it
- **Misuse** (outsiders, sign-in, roles, uploads, payments, personal data): who would want to misuse it, and how? Think of the stranger, the curious customer, the former colleague. What stops each one?
- **Forbidden attempts** (roles, several customers, messages): with two test accounts, one reads, changes and deletes what belongs to the other; a forged message and a repeated one are sent. All five against a started copy, never against a stand-in.
- **Seven failures** (payments, messages, background work, AI actions, irreplaceable data). Usual answers: *fails*: the user sees it and no work is lost · *slow*: a time limit, then a clear message · *wrong result*: it is checked before it is used · *twice*: one effect, kept by a rule of the database and not by looking first · *wrong order*: an older message never overwrites a newer state · *gone for good*: restoring was tried · *too fast*: a limit on number and cost. Each one says who notices it, and where.
- **Scored examples** (AI answers, AI actions): right answers with their source, questions to refuse, questions that the material does not answer, material that this person may not see. The pass mark is fixed before the first run, and the owner sees it. Propose the check.
- **Threat model:** if the project has one, or its profile names a sensitive fact, update `THREAT-MODEL.md`: the new way in under "Where outside data enters", new people under "Who may attack".

**A table is finished when every row of the form is there, once, and every column is filled.** A row that you leave out looks like a question that you forgot.

**Every answer becomes a criterion or a risk.** Write the criterion into the contract or package, with an own id and a proof: one that a command can show, not "is secure". Then name this id in the table. What you do not want to build is `risk: …` with the whole sentence there in the table, in words that the owner understands, and not a number such as "risk: R1". **Only the owner accepts a risk.** Never write it under "Accepted risks" as if they had; if it stands there, then with "proposed, the owner decides". A row that cannot happen here gets `does not apply:` with the reason.

## 6. The order of the work
- **Something new:** first a skeleton, alone: the thinnest way through all parts, with a fixed answer, started and tested. Then the contracts between the parts. Only then the parts.
- **Something that is there:** first tests that hold what the touched code does today, before anybody changes it. Then the change.

## 7. Look again
Run `wz objective --check <id>` if `wz` is there, and repair what it names. Otherwise open the files once more and go through them by hand:
- Every line of the form is there. `Simplest` and `Chosen` name an option of the table.
- For each word behind `Brings` its table or line is there. Count the rows of attempts (five) and failures (seven), and look at the last column of each.
- Every id in a table exists in the package.
- The JSON is valid, and `purpose` and `stage` of a new check are words that the forms name.

**`approved` stays `false`.** Tell the owner in short, in their words: what you chose and why, what it costs to change it later, each risk that they would have to accept, and what is open. Then wait.
