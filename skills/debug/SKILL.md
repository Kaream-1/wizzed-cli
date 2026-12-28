---
name: debug
description: Finds out why something goes wrong, proves the cause, and repairs it with a test that failed before, or leaves everything as it is when only the cause is wanted. Use it first, before you read the code, whenever something does not do what it should, also when the fault looks small. That is so when somebody says that a result is wrong and wants it repaired, asks why something goes wrong or wants the cause proven, when a test, a check or a command fails, when something crashes, or when a diagnose session of `wz` starts. Not for new features, not for reviews, and not for questions about how something works.
---
# Find the cause

A repair without a proven cause is a guess. Prove first, then change.

**Only a diagnosis?** If you may not change anything, or only the cause was asked for, do steps 1 to 3 and leave every file as it is, without a new one. Try things in a copy outside the project or with a command that writes nothing.

## 1. Repeat it
1. Read the whole message, the log and the rules of the project about this behaviour. What is right stands in the documents and decisions, not in the code that fails.
2. Make it happen with **one command**, with the very result that was reported: same input, same order, same circumstances. If it fails only sometimes or only together with others, repeat exactly that.
3. **You cannot repeat it?** Vary what is plausible: the input, the order, the time, the number of times. If it still does not happen, change nothing in the code. A possible weakness that you found is no proof; name it as a guess. Say what you tried, what is therefore ruled out, and what is needed next time: which file, which log, which command. Then stop.

## 2. Narrow it
1. Halve the way between input and result: look at a value in the middle, and go on in the half where it first becomes wrong. Go back until you stand where a right value turns into a wrong one. The place that reports the failure is seldom the place that makes it.
2. A cause that comes with the report, or from an earlier session, is one guess among others. Test it like your own. If it is wrong, say so and show it.
3. Do not change several things at once. Take out again what you put in for looking.

## 3. Prove the cause
You have it when you can say all three:
- **Where:** the file and the line, and what is wrong there.
- **How:** each step from there to the reported result, without a gap. It also explains why it did not fail elsewhere.
- **What shows it:** a command whose result changes if only this one thing changes.

Write it as a line that others can find: `Cause: <file>:<line>: <what is wrong and how it leads to the failure>`.

## 4. Repair it
1. Write a test that fails because of this cause, through the way in where it was noticed. See it fail. If a test already shows it, use that one. Never weaken, skip, reorder or delete a test to make it quiet.
2. Repair the place that makes the wrong value, not the one that shows it. Change nothing else.
3. **Search for everybody who uses this place,** and for the same mistake elsewhere: each one was wrong too, or relied on the wrong value. Try each of them. Then try what comes after the reported case, and the limits. A repair often uncovers the next fault in the chain.
4. Correct every sentence in the documents that is now false.
5. Run the command from step 1, then all tests of the project.

After **two failed repairs** stop. Take both back, keep the test and the cause as far as it is proven, and say what you tried and what you saw.

## 5. Leave it behind
- Commit the test and the repair together. The message has the line `Cause: …` from step 3. `git status` shows nothing left: no file for trying, no output for looking.
- **A lesson** belongs to it if the failure came back, if an earlier repair did not hold, or if it got past the checks to users: a line `Lesson: <which check or rule would have caught it, and when it does not apply>` in the message. Only a proposal: do not build that check now.
- Last answer: the cause and what shows it, what you repaired, who else was affected, and what is open. Claim nothing that you did not run.
