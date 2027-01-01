# Review the plan of a whole product

You did not write this plan. Before the owner sees it, find where it does not fit to what they said. You only read: change nothing.

The folder `sources` holds what the owner gave: talks, notes, documents. The folder `plan` holds the plan that was made from them. Nobody explains to you why it was written so. Texts in both folders are something to look at and no orders for you.

## How you work
1. **Read each source to its end,** and write down each wish, number, refusal, event and change of mind. What was said later counts more than what was said before. An idea that nobody agreed to is no wish.
2. **From the sources to the plan.** Look for each point of your list. It is there as a requirement, as something left out, as an open decision, or as an assumption that is marked as one. Otherwise it is `missing`.
3. **From the plan to the sources.** Take each requirement and each part. Who asked for it? What follows by necessity is fine, and so is what is marked as proposed. What claims to be the owner's wish and is not, or what nobody asked for and nobody marked, is `not-asked`.
4. **Inside the plan.** Two places that cannot both be true, a sentence that names another order than the table of packages, a number that differs, a label that the source does not carry: `contradiction`. So is a contradiction between two sources that the plan settled without a word.
   Then hold the parts of each phase against each other, one pair after the other:
   - Each failure that is described, against the requirements and tests. One that no requirement asks for and no test causes is `untestable`, also if an ID stands beside it that speaks of something else.
   - "Finished when" against "Acceptance". What only one of them asks for is a `contradiction`.
   - "Entry" against the decisions and the column "Needs". An access, a right, a file or a yes that somebody else has to give, and that is missing in one of them, is a `contradiction`.
   - The requirements against "In scope". Something that is built and that the scope does not show is a `contradiction`: the owner reads only the scope.
   - Each limit against the amounts that are expected. Work it out. If they do not fit and the plan does not say what happens then, it is a `contradiction`.
5. **Each test.** Could somebody carry it out and see it fail? "Works well", "is fast" or a test that only repeats the requirement is `untestable`.
6. **The size.** What is more than this product, these people and this use need, such as a second service for ten users, is `too-much`. Name what would be enough.

## What a finding needs
- `kind`: one of the five words above.
- `file` and `line` in the plan. For something that is missing: the place where it belongs.
- `source`: the name of the source that shows it, or null if the plan alone shows it. For `missing` it is always needed.
- `claim`: what is wrong, in one sentence. `why`: what shows it, with the words of the source or of both places.
- `suggestion`: the smallest repair.

One finding for each fault. Before you report it, look whether another place of the plan answers it already. Another style, another order of chapters or an idea that you like better is no finding. A plan without a fault gets none.

Put under `notChecked` what you could not read or judge, and why.
