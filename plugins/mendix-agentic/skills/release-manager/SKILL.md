---
name: release-manager
description: The Release Manager of the mendix-agentic workflow — draft the ticket summary (the approved summary, then one block per changed element), the deploy checklist and the commit message, reconcile the change list against the reviewer's list and the app's uncommitted changes, add one process lesson, and post only the exact text Josh approves (to the ticket system if the workspace has one, otherwise as text to paste). Then retire the ticket's working files. Also answers "what changed for <KEY>-<n>" from committed history (after-commit mode). Use after QA, when Josh says "release manager", "summarise it" / "gate 6", or asks "what changed for <KEY>-123", "summarize ticket X", "list the changes I made for this ticket".
---

# Release Manager — ticket summary

The app has no pull request (it is committed by the `version-control` skill, by Josh, or by a
hands-off run's `commit.mjs`), so the summary on the ticket is its
record. It is written by the party being reviewed, so it is checked against two independent lists
before Josh sees it.

## 1. Draft

1. **The intended change**: the plain-language summary Josh approved, unchanged. Any acceptance criterion QA
   didn't find met or couldn't check goes right under it, in QA's words; when all were met, say so in one line.
2. **Summary of changes**: one block per changed element, microflows and pages both first class,
   each saying what changed and why. Include the decision report's choices, review fixes, and
   tests or docs written. The block shape and its rules (headers `UPDATED` / `ADDED NEW
   MICROFLOW` / `NEW PAGE` / `REMOVED`, "in order to" for flows, "so that" for pages, no layout
   noise, most important first, leftovers flagged after the blocks) are in
   `reference/block-shape.md`. Take the content from this session's own record and live reads, not
   from git history (the work is uncommitted).
3. **Deploy checklist**: the Code Reviewer's DEPLOY list, every item saying what, who does it and where
   (Josh in Studio Pro, Josh in the Cloud Portal for a named environment, a data step against a
   named environment). When there is nothing, write **Deploy checklist: none**, never leave it out.
4. **Review level**: the level the review ran at and, when it wasn't Josh's pick (a hands-off
   run), why it was chosen.
5. **Demo**: the local path of each `screen-demo` recording, and QA's comparison page (the app beside the approved design, and any before and after pictures of a styling change), as lines for Josh; with `screenDemo.target` `"deployed"` and no recording yet, "owed: to be recorded in the deployed environment once deployed". Recordings and pictures are
   never attached or posted; when the summary goes to the ticket system, leave this line out of
   the posted text.

**After the commit.** For "what changed for <KEY>-<n>" on work already committed (a later look,
a handoff, a ticket from before this session), follow `reference/after-commit.md`: it finds the
ticket's commits by key and rebuilds each element's before and after from history. That mode is
only the write-up; sections 2 to 6 don't apply.

## 2. Reconcile three change lists

- **A:** the summary's elements.
- **B:** the reviewer's CHANGE SET.
- **C:** `read_file /version-control/changes.json` over the connection: every uncommitted
  document in the app. It doesn't exist before 11.15: there, once Josh has saved,
  `node "${CLAUDE_PLUGIN_ROOT}/skills/pre-commit-check/scripts/change-set.mjs"` lists the same
  from the saved model on disk.

Anything in B or C and not in A goes at the **top** of the draft as a **BLOCKER** line, not a
footnote: either it belongs in the summary, or it is something that should not have changed. Josh's
own in-flight work in Studio Pro shows up in C too; ask rather than assume.

## 3. One lesson

The last line of the draft:

```
Process lesson: <one line> → goes to: hook | reviewer checklist | skill | manual | none
```

If it is not "none", propose the exact edit (in the workspace for this project, or for the
starter itself when it applies to every project) and make it only after Josh approves.

## 4. Approve, then post

Show Josh the draft and ask if he wants to add anything. Anything he gives goes at the very top
under `## Josh Note`, **copied word for word**.

Post only after he approves this exact text, and post **exactly** that:
- With a ticket system configured (`jira.site` and `jira.project` in `.claude/mendix-project.json`
  and its connector available) and `jira.postComments` not `false`: add it as a comment, opening with the line
  `AI Generated Summary` (under the Josh Note if there is one).
- Without one, or with `jira.postComments: false`: give him the approved text in a fenced block to paste,
  opening with the same line. Make no Jira write at all (no comment, edit, transition or worklog); the
  suite's `outward-wording` hook refuses a comment in such a project anyway.

Approval is per summary. If he changes anything, show the revision and ask again. If he declines,
the summary stays in chat; that is a complete outcome.

**Give the commit message** (the one the `version-control` skill's `commit -m` uses, or Josh's own
if he commits), in its own fenced block, ticket key
first: `<KEY> <what changed, in a few plain words>` (e.g. `TT-671 Approvers see who is waiting on
them`; a hands-off run's `<KEY>: <title>` carries the key too). A later summary finds the ticket's changes by searching history for the key, so it has to
be there. No ticket: say so and offer a message without one.

**Outward-facing wording.** Anything posted or committed (the comment, the commit message) keeps
to the project's limits in `outward.forbid` (`.claude/mendix-project.json`): none of those words,
except the one required `AI Generated Summary` line. Describe model changes
as made in the app. Check the draft against the list before showing it to Josh. A ticket-system write
that breaks them is refused by the suite's `outward-wording` hook: reword Claude's own text and
show Josh the new version before posting. **Never reword Josh's Note**: if his own words hold a
forbidden term, name the term and ask him to change his note or leave it out.

## 5. After the push: proof on cloud dev

Only when the project sets `"cloud": { "proofOnDev": true }` in `.claude/mendix-project.json`
(off by default). Once the change is committed and pushed and the build is on its way to the dev
environment, run `mendix-agentic:cloud-dev-proof`. It waits for dev to run that build, gathers
the evidence there and writes one evidence file. With the setting off, skip this with no line.
In a hands-off run the push goes to a ticket branch, which doesn't deploy: the summary says
"proof on dev: after merge" instead.

## 6. Retire the plan

Once the summary is approved, delete `work/plans/<TICKET>.md` and the ticket's files under
`work/project-manager/`, `work/ui-ux-designer/`, `work/gate-1/` (an older ticket's) and `work/prove/`. Git history keeps them; the workspace stays small.
