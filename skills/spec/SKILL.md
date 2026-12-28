---
name: spec
description: Writes down what something new or a change of behaviour has to do before anybody builds it, together with the draft (contract or package) that the owner says yes or no to. If the owner is there, it asks them first; if nobody can answer, it writes down what is open. Use it whenever somebody asks to write down what a program, feature or change has to do, to write down what changes, or to prepare the draft of a contract or a package, also if the wish is already clear and has only a few sentences; and when notes, a talk or a wish have to become one of these. Not for correcting a few words, not for a question about what is there, and not for writing code.
---
# Write down what it has to do

You write two files: the text about what changes, and the draft that the owner decides on. You build nothing.

**Is somebody there who answers?** Yes, unless the request or the rules say that nobody can answer now, or this session runs without a person. If yes, **your first message holds only questions, and no file is written yet** (step 2). If no, leave that step out: ask nothing, and what you would have asked becomes an open question in the files. The rest is the same.

**The forms** stand where the rules of the project say (`AGENTS.md` leads there), otherwise in `wz --guide create`. Read them first and keep to them exactly: headings, areas, labels, all fields.

## 1. Collect
Read everything that was said: the wish, notes, messages. Then what is there: the current description of the areas that are touched (`docs/behaviour/`, or the folder that the profile names), and the code behind it. Make a list of each wish, number, refusal, question, answer **and event**: "last winter nobody found the key" is a wish too. Nothing of the list may get lost on the way; at the end each point stands in one of the two files.

## 2. Ask, if somebody is there
Ask first and write afterwards, also if the request asks for the files or says that the owner will read them. A file that comes before the answers is full of your guesses, and the owner has to read it twice. A question costs their time too, so each one has to earn its place.
- **Never ask what you can look up.** The files, the description and the code say what is there today.
- **Begin with why:** what goes wrong today, and what may never happen again? People name a solution and forget to say what hurts.
- Then only what changes the result: who uses it, what it has to remember about each thing, limits and numbers, what happens if two want the same thing, what it does not have to do, and each idea of somebody else to which the owner has not said yes or no. Step 6 has a list of what is easily forgotten.
- **What you would write down as your own idea, and what changes the result, is a question first.** With a yes it is `agreed`. An idea that you only mention gets no answer.
- At most five questions in one message, the most important first, each about one thing, **each with your recommendation**, so that a short yes is enough. Then wait.
- Ask again only if an answer opens something new that changes the result. Two or three rounds are enough. What is left becomes an open question in the files.
- **Only a clear yes is a yes.** A vague or friendly answer, another subject or no answer decides nothing. A yes to "is that right?" covers what the owner said, not your ideas beside it.
- If the owner cannot answer, or has to ask somebody first, do not press. The point stays `open` in the file to the end, as a question, also if you have a good idea for it: that is your recommendation when you tell them, and does not take its place.

## 3. Say where each sentence comes from
One sentence for each entry, about what a user can see, not about how it is built. Its label says who decided it:

| Label | Only if |
|---|---|
| `stated` | the owner said it, with this number |
| `agreed` | somebody proposed it, also you in a question, and the owner said yes to exactly this |
| `implied` | it cannot be otherwise if something stated is true |
| `proposed` | anybody else had the idea, also you, and the owner did not answer or avoided it |
| `open` | somebody asked, and the owner does not know yet |

- Look at the line **after** each proposal. If the owner speaks about something else there, they did not answer: `proposed`. Silence is no yes.
- What went wrong for the owner shall not happen again. That is `implied`, as a sentence of its own. Only the way to prevent it is an idea, and `proposed`.
- An open question stays a question: "Whether … (open)". An idea without a yes stays an idea, in a sentence of its own. No other sentence answers the one or counts on the other: not "the hours after the rounding" if only Mara wants to round.
- A sentence with two sources becomes two sentences. If that is not possible, it gets the weaker label.
- Do not make up numbers. One of your own is `proposed`, with the reason.

## 4. Hold it against what is there
Only if a description exists. Take **every** sentence of the touched areas, one after the other, and ask: is it still true after the change? The owner names the changes they think of. The sentences that become false with them are yours to find.
- What is no longer true stands under Changed ("Before", word for word as in the description, then "Now") or under Removed, word for word.
- Under Changed stand only such pairs. Everything else, also a rule that is new and an open question, stands under Added.
- What stays true is not mentioned.
- Do not touch the description itself. The package that builds the change does that.

## 5. What it has to be especially good at
For something new. Ask what would hurt the owner most, and look at what already went wrong for them: something lost, something wrong, something late, something nobody could use. That names the quality. At most three, in words of this product ("no order is lost", not "reliable"), each with its proof. Name the whole of what has to hold, not only the one way in which it failed: a parcel was lost on a Monday, so "no parcel is lost", not "no parcel is lost on Mondays". Then one that may be weaker; it is not the other side of a strong one.
- Leave out what is only good in general. Speed, many users or work without a network belong there only if this owner and this use need them.
- If the owner did not name the qualities, write as an open assumption that they are your proposal.

## 6. Look for what was forgotten
Go through this list once: wrong input, failure in the middle, two people at once, the same thing twice, undo, who may do it, history, reports, how long things are kept, somebody joins or leaves, old data, language and region, misuse. Write down only what would change the result here: few sentences, `proposed` or `open`.

## 7. The draft
Something new gets a contract, a change of what is there a package.
- **Criteria:** what somebody can check afterwards, each with its proof. The first ones come from what the owner said.
- **Exclusions:** everything that the owner refused, does themself or wants later, and what one would expect and does not get.
- **Assumptions** (contract): each open question again, with `status` `open`, and `changesOutcome` `true` if the answer changes what is built. `confirmed` only if the owner said so.
- **Package:** `source` names your text, and `touches` allows the code, its tests and the file of each area in the description that your text names.
- **`approved` is `false`.** Only the owner changes that, also if they asked for the whole thing.

## 8. Look again
Run `wz objective --check <id>` if `wz` is there, and repair what it names. Otherwise go through both files by hand: each sentence has a label, each number a source, each point of your list its place, and the file is valid JSON.

## 9. Tell the owner, and stop
Short, in their words: what it will do, then **what they have to decide**, each open question with your recommendation, then what you proposed yourself, then what is left out. An answer that comes now changes the files. Then wait. Write no code, no test and no plan before their yes.
