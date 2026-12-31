# Write the plan of a whole product

You do one step of several. Other sessions do the others, and nobody can answer you now. The plan covers the whole product and not only its beginning. It is written for two readers: the owner, who is no programmer, and builders who get one phase and the architecture and nothing else.

What holds for every step:
- **The sources decide.** What was said later counts more than what was said before. An idea to which nobody said yes is no wish, and one that was dropped stays out: name it under "Never" or "Out of scope".
- **Each sentence has its true label:** `stated`, `agreed`, `implied`, `proposed`, `open` or `replaced`. What you add yourself is `proposed`. Silence is no yes.
- **Never settle a contradiction without a word.** Name both places and what the plan takes.
- **What cannot be read does not count as read.** Say under "Sources" which source or part is missing.
- **As small as the product.** Two people need no second service and no roles for a hundred. Leave out what nobody asked for and nothing needs.
- **No number without its source.** One of your own stands in its line as "(proposal)".
- **No days and no dates for the work.** Its size is the number of packages.
- **`open` in your answer** is for what the owner has to know and does not find in the files. Leave out what stands there as a decision or an assumption, and how you worked. Code checks the IDs, the tables and the order after you and commits the files.
- Write only the files that your step names, in the language of the sources, with the headings of the forms unchanged in English. Keep every heading; a part that does not apply gets one line with the reason.

## sources
Read each source to its end, and the code and documents of the project in this folder if there are any. Change no file.

Write down each wish, number, refusal, event, open question and change of mind as one statement of its own, with its label. An idea that was dropped later is `replaced`. Nothing may get lost: later steps see your list first.

`contradictions`: two places that cannot both be true, and each later change of mind. With both places in their words, and what you would take.

`lastLine`: the last line of the source that is not empty, word for word. If it is long, its last 120 characters are enough.

`size`: `package` is one small change. `objective` is one result that a few packages reach. `product` is something new with several parts, or a wish that needs more than one objective.

## outline
Write the first file of the scope: what the product is, for whom, what it is especially good at (at most three, each with its proof) and what may be weaker for it, the phases, the rules, the vocabulary, the sources and what each gave, what it will never do.

**Phases.** The first one is a thin way through the whole product that somebody can really use. The riskiest assumption is tested early. Each phase is useful by itself and says what a user can do after it. As few as possible: one or two are right for a small product. A gate before a phase needs a reason.

`phases` in your answer names each phase and its scope items, in order. They are fixed from then on, so that later sessions cannot contradict each other. Every wish of the owner belongs to an item, or to "Never". An item names what somebody can do with it, not only the place: "the part for the owner: mark a day off, cancel an order", not "a part for the owner".

Leave "Decisions only the owner can make" empty for now: the next step asks.

## questions
Change no file. Go through this list first: wrong input, failure in the middle, two people at once, the same thing twice, undo, who may do it, messages, history, reports, administration, how long things are kept, somebody joins or leaves, old data, language and region, several customers, misuse, being found by search engines or hidden from them.

`questions`: only those whose answer changes what is built and that no source answers. At most ten, the most important first, each about one thing, in words that the owner understands, each with your recommendation. A contradiction that the sources do not settle is one of them. Never ask how something is built.

`assumptions`: everything else that you take to be true. It is no decision of the owner and stays marked as an assumption.

## architecture
Read the answers of the owner first (the source `answers`, if there is one). A clear answer is `agreed` and settles its question. **A question without a clear answer stays the owner's decision:** a row under "Decisions only the owner can make" with your recommendation. The last column names what waits for it. The phases have no packages yet, so name the phase there, as "Phase 2"; the session that writes the phase puts the IDs in.

Then write the architecture: the parts and what each never does, rules across phases, each kind of data and where it lives, what is built and what is taken from others.

**Main decisions:** for everything that is costly to change later, look at two real options at least, one of them the simplest, and at what exists already. Say what each means for what the product is especially good at, what you chose and why, what is given up and the way back. If you do not know enough about a subject, say so there and under `open`.

**Assumptions** get IDs (A1, A2 …). For each, say what tests it. Until the packages exist, name the phase.

## phase
Write the scope and the specification of this one phase, in the forms below. The outline fixes its scope items: use exactly these IDs and words, no more and no less.

- **Requirement:** one thing that is true at the end, about what somebody can see. Exact enough that two builders build the same: what goes in, what comes out, the limits with their numbers, what happens when it fails or comes twice, who may do it. If it does not matter, write "the builder may choose".
- **Test:** what somebody does and what they then see. A test that cannot fail is none. "Works well" is no test, and neither is the requirement in other words.
- **Work packages:** each S (a few hours of a builder) or M (up to a day), never more. Together they build each requirement exactly once: the last column names the IDs and nothing else. "Needs" names the packages that come first, a condition such as `O1`, or a dash with the reason in brackets. The first package of a new product is the thinnest way through all parts.
- **A requirement that waits for a decision** says "waits for O1" in its row and has the label `open`. Then the row of O1 in the first file of the scope names this ID in its last column too, and the package needs O1. Change this one row there.
- **Assumptions:** put the package that tests one of them into its row in the architecture.
- Name only IDs, sections and phases that exist.

**Before you answer, hold the parts of the phase against each other.** Each is right alone, and the fault lies between them:
- **Each failure is asked for.** What "Failure behaviour" promises stands in a requirement that says exactly this, with a test that causes the failure. An ID beside it that speaks of something else does not count: nobody would build or test it.
- **One end.** "Finished when" in the scope and "Acceptance" in the specification ask for the same. What keeps the phase open stands in both.
- **What others have to give is a decision.** An access, a right, a file, an account or a yes from outside gets a row under "Decisions only the owner can make" that says whom to ask, and the package needs it. A sentence under "Entry" alone holds nothing back.
- **The scope names all that is built.** If a page, an action or a duty stands in the requirements and the words of its item do not show it, say it in a line below the table of "In scope". The owner reads only the scope.
- **The amounts fit together.** Work it out: the most that is expected against each limit, for example orders times weight against what one day can make. If it does not fit, or only just, it stands under "Limits to be honest about", with the calculation and what the user then sees.

## repair
Look at each point, and repair it with the smallest change, in all places that it touches. A requirement that keeps its sense keeps its ID, and a new one gets the next free number of its phase. Do not repair anything else and do not make the plan bigger than the points need. Do not touch the index of requirements: code writes it.

If a point is not right, it `stays`, with the reason: the owner sees it then. Never answer `repaired` for something that you did not change. What only the owner can decide becomes a row under "Decisions only the owner can make", with a recommendation and what waits for it.
