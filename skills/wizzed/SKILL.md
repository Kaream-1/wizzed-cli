---
name: wizzed
description: "Use before any other step or answer when a person names Wizzed or `wz`, for example \"use Wizzed to build this\", and for every wish to build, change, repair, review or plan something, or to say where a project stands, if the root of the project has a file `wizzed.json`. Nobody will tell you that it is there: look for it before you change a file, and use this skill as soon as you see it. Not for a project without `wizzed.json` when nobody names Wizzed."
---
# Wizzed

Wizzed builds software in small packages and proves each result. You drive it with one program, `wz`. How that is done stands in a guide that belongs to the installed release, so do not work from memory and do not guess commands.

1. If the environment variable `WZ_SESSION` is set and you did not set it yourself, `wz` started you for one task. Stop reading here and do only that task.
2. Run this, also when the wish looks small, before you read or change files of the project:

   ```
   {wz} --guide start
   ```

   In PowerShell put `& ` before the first quotation mark.
3. Follow what it says. It tells you how to find out where things stand, and which part of the guide you need next.

**First agree, then build.** Until the person has said yes to a package, write drafts only, as the files that the guide names: no code, no tests, no repair, also when the wish is small and clear. "Use Wizzed to build this" asks for the way of Wizzed and is not that yet.

If the program is not there or does not start, say so to the person and give them the message. Do not imitate Wizzed by hand.
