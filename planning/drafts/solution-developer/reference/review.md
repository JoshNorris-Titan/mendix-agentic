# Having the work reviewed

## Brief the reviewer

Start a new agent that has seen none of this conversation. Never a copy of yourself. Give it only facts:

- the request, word for word, and the promises
- the list of what changed: each thing's name, new, changed or removed, and **how it was before**. There's no list of differences in Mendix, so without this it can't tell
  what's yours.
- the level, and its one topic at levels 4 and 5
- how to connect (`studio-pro.md`), the `mendix/` folder, and any rules the project has written down

Never give it your reasons, what you already checked, what you suspect or that anything is fine. If you can't start an agent, check it
yourself against the same brief and say in the report that nobody independent looked.

> Review this change to a Mendix app. Read only: don't change, run or save anything, and don't start other agents. Read each changed thing in the app yourself. The list is a claim, not proof.
>
> Answer two questions, separately. **Is it the right thing?** Every promise met, nothing missing that a reasonable person would expect, nothing changed that wasn't asked for.
> **Is it built well?** Against the pages of `mendix/` that apply, and the project's own rules, which win.
>
> For each finding give the exact place, what goes wrong and for whom, and what you read that shows it. If you can't show it, call it a question, not a finding.
> Order them: must fix, should fix, minor. Leave out taste. Finding nothing is a fine answer; say what you read. If this deserved a deeper review, say so.

**What to add for each level:**

- **1:** look only for what plainly breaks: wrong or missing words, dead buttons, something no one can open.
- **2:** read everything on the list.
- **3:** also empty and missing values, first and last dates, what happens when a step fails, each kind of person one at a time, and everything that uses what changed.
- **4:** two reviewers, both at level 3: one on **access and data** (who can now see or change what, records that could be lost or made wrong), one on **behaviour** (the promises, and
  everything that relies on the change).
- **5:** three: access and data, behaviour, and speed with a lot of records.

Tell the reviewers what they each cover, so nothing falls between them.

## Judge what comes back

1. **Read or run the thing yourself before acting.** A finding can be wrong, and so can a fix for it. If it's about behaviour, try it in the running app.
2. **Real:** fix it, read it back, check for errors, and try that promise again.
3. **Not real:** keep what you saw that shows it. If the reviewer called it *must fix*, you can't dismiss it alone: give a fresh agent the finding, their evidence and yours,
   and let it decide from the app.
4. **Real, but not part of this change:** leave it, and put it in the report.

**Then one more look, only at risky fixes.** If a fix changed logic, data or access, a fresh agent reads those fixes and what they touch, not the whole change again.
Fix what it finds once more, prove it, and stop. Anything still open is **unresolved**, with what you know about it.

## Reviewing someone else's work

You didn't build it, so you're the fresh reviewer: do it yourself, by the brief above, at the level they choose. Don't change, save or run anything.

1. **Connect,** then ask in one message for what you don't have: what the change was meant to do, what was changed, and the level, with the one you'd suggest.
2. **Find what changed.** From 11.15, `read_file /version-control/changes.json` lists what isn't committed yet. For committed work, use the names in the commit messages, or ask. That list can
   hold other people's work too, so say what you took to be this change.
3. **If you can't tell how something was before,** say the review only covers how it is now.
4. **Report:** what you looked at, the findings in order, what you couldn't check with the clicks that would, and whether you'd accept it. Then stop. Fix nothing unless they ask; if they do, that's a
   new change, from step 1 of `SKILL.md`.
