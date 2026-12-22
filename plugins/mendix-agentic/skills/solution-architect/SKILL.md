---
name: gate-2-plan
description: Gate 2 of the mendix-agentic workflow — after Josh approves Gate 1, write the plan to a file (requirements, documents touched, approach, decision log, how we'll know it worked, review tier and level), get a fresh-agent critique for risky changes, then stop for approval; with "auto-approve" from Gate 1, go straight on unless the plan found something Gate 1 never mentioned. Use right after Gate 1 is approved, when Josh says "gate 2" or "plan it", or when picking up a ticket that has no plan file yet.
---

# Gate 2 — plan, then stop (or go on, when Josh said auto-approve)

The plan is written to a file so it outlives the session, and so the reviewer at Gate 4, the
proof at Gate 5 and the summary at Gate 6 have something to check against. Josh approves the
file, not a chat message.

**When the project leaves out this step** (`"plan"` in `workflow.skip`; session start says so),
Gate 1's approval is the go-ahead. Write the plan file anyway, as the build's working notes: the
reviewer at Gate 4, the proof at Gate 5 and the summary at Gate 6 all read it. But don't run the
critic, don't show it to Josh and don't stop: go straight on to Gate 3, and say in one line that
the plan step was left out. Copy the approved Gate 1 wording in unchanged as usual.

## Auto-approve

Gate 1 leaves its page at `work/gate-1/<TICKET>.html` and its record at `work/gate-1/<TICKET>.json`.
When Josh approves, Gate 1 writes a top-level field there:
`"approval": { "answer": "approved" | "approved-auto-approve", "round": N, "at": "<ISO date>" }`.
Read it first, and write under **What Josh approved at Gate 1** a line
`Gate 1 page: work/gate-1/<TICKET>.html` and a line `Auto-approve: yes` or `Auto-approve: no`:

- `approval.answer` is `"approved-auto-approve"`: `Auto-approve: yes`. `"approved"`: `Auto-approve: no`.
  Any other value: `Auto-approve: no`.
- The approval counts only for the page Josh last saw: its `round` must equal the file's latest round
  (Gate 1 reopened after an approval voids it; then Gate 1 is not approved, so go back to it).
- **The file wins over the session's words.** Only when there is no file, or no `approval` field in
  it, take it from Josh's approval words in the session: "auto-approve" in them gives
  `Auto-approve: yes`; otherwise `Auto-approve: no`.
- Gate 1 is always that page; there is no other form of its output to read.

With `Auto-approve: yes`:

- **Gate 2 doesn't stop.** Write the plan as below (the critic still runs on a risk-surface plan),
  set **Status** to "Gate 2 auto-approved", say in one line that the plan is written and where,
  and go straight on to Gate 3.
- **The review level doesn't stop either.** At the end of the build, Gate 3 takes its own
  recommended level with no stop and records it (`gate-3-build`, *Finished*).
- **Unless the plan found something Gate 1 never mentioned.** Stop for Josh as without
  auto-approve, and say which of these it is, in one plain line each, when the plan:
  1. changes **who can see or change what**: security, access rules, module or user roles, demo
     users, anonymous access, a page or flow opened to another role;
  2. **deletes data**: removes an entity or attribute that holds data, a flow or step that
     deletes records, or a data fix that removes them;
  3. **can't build the design as Josh approved it** at Gate 1 (the Gate 1 page): a widget the app
     can't have, a layout that needs a part that doesn't exist, anything that would look or work
     differently from what he saw.
  "Mentioned" means Gate 1's approved wording or its page says so in plain words. When in doubt,
  stop. A plan with any **security change for Josh's approval** (an access rule change that gives
  more access, *Write the plan file* step 6) stops too, mentioned at Gate 1 or not. So does a plan
  that **deletes a document, folder or module, or moves one to another module** (`restructure.mjs`,
  *Write the plan file* step 8), mentioned at Gate 1 or not: its plan output goes in the plan file as
  it printed, every line of what is deleted, deleted along with it, fixed and moved, and any access change. Once Josh approves the plan, the rest goes on as auto-approve says (the review level
  included), unless he says otherwise.
- **What auto-approve never changes:** Gate 6's stop for Josh's approval of the summary, and his
  word before a switch or new branch (`version-control`).

## Write the plan file

1. **Investigate read-only first**: the live model over the connection for every document the
   change might touch. Disk matches the model on 11.15, but the connection is the source of truth.
   When the change involves accounts, roles or who sees what, also read Project Security (demo
   users, their roles, guest access) and say what is there.
2. **The plan file is `work/plans/<TICKET>.md`** in the workspace (no ticket: a short kebab-case
   name and today's date). Copy `templates/plan.md` there, copy the approved Gate 1 wording in
   unchanged, and write the `Gate 1 page:` and `Auto-approve:` lines from `work/gate-1/<TICKET>.json`
   (*Auto-approve*, above). Fill every section. Keep it short: Josh reads plans, so a
   plan that needs scrolling has failed.
3. **Requirements and documents are the contract.** In standard Mendix mode
   (`standardMendixMode: true`; session start says so), a screen's requirements name Mendix's own
   widgets: a table is a Data grid 2, the rest stock and Marketplace widgets
   (`studio-pro-authoring/reference/pages.md`, *Standard Mendix mode*). When Josh approved a
   design at Gate 1, the requirements build that design: name the page it goes on and anything
   in it the app can't do exactly (and with auto-approve, that is a reason to stop, above). Number
   the requirements. List every document the change will create, modify or delete. Gate 4's
   reviewer is handed both lists and checks the build against them; anything built outside the
   list is a finding.
4. **How we'll know it worked**, split three ways: what Claude checks (error check on each
   document; always), what Claude runs (the app via `mendix_app` where allowed, unit tests, a look
   at each changed screen as each affected role beside the design approved at Gate 1, and for a
   theme change the screens the style can reach), and what needs Josh. A project with
   `tests.unit: false` has no unit tests: plan none, and list the clicks Josh will try instead.
   Then the **Demo** line: what `screen-demo` records (roles, path, one edge case): in the local
   app when Gate 4 closes (`screenDemo.target` `"app"`, the default), or in the deployed
   environment once the change is deployed (`"deployed"`), or "none" when nothing a user sees
   changes. **A flow that opens a page or returns to one at its end** behaves differently
   depending on where it was started, so one route proves little: the Demo line lists **every
   screen that can start it**, found from the live model (the flows that call it, up to a page;
   the buttons and events on pages and snippets that run it; menu items; the home page), and the
   demo runs the flow once from each. Gate 4's reviewer checks the list is complete.
5. **Set the review tier and a first review level** from the documents list. The level is
   picked again when the build ends, from what was actually built (`gate-3-build`); this one is
   the forecast. Take the highest tier any document hits:
   - **cosmetic** (layout, styling, captions, widget names; nothing that changes behaviour, data, security, a constant or
     data source) → level 1–2;
   - **logic** (microflows, entities, attributes, associations, pages with data sources,
     enumerations, Java/JS actions) → level 2–3;
   - **risk surface** (security, access rules, role grants, scheduled events, constants,
     Marketplace modules, anything cross-module, money paths) → level 4–5, and name the angles.
6. **Access rule creates and changes** (`studio-pro-authoring/reference/security.md`, *Creating
   and changing access rules*). Each is a **Claude step** on the versions where the connection
   makes it, and **Josh's Studio Pro step** (in *Needs Josh*) where it refuses, as
   `access-rules.mjs plan` says for this app's version. On 11.12.2 a rights change or a rule
   removal retires the old rule (its XPath becomes `[false()]`); add an optional tidy-up to
   *Needs Josh*: delete that retired rule in Studio Pro when he likes. Name each rule by its entity, roles and
   XPath, never its position. Then sort every change:
   - **Gives more access → a security change for Josh's approval.** A new rule, a wider or removed
     XPath, more member or default rights, `allowCreate` or `allowDelete` true, a role added to a
     rule. An XPath change that isn't plainly narrower (only a condition added, nothing removed or
     loosened) counts as wider: when in doubt, flag it. When `access-rules.mjs plan` prints
     `ALSO AFFECTS`, the plan names every role in that rule, and a widening for any of them is
     flagged. List each under **Security changes for Josh's approval** in the plan, in plain words
     (who gains what), with any house-rule exception it needs. Josh approves these in the plan even
     with auto-approve: a plan that has any stops for him.
   - **Takes access away** (a rule removed, a narrower XPath, fewer rights, a role removed): listed
     plainly in Requirements and Documents; no separate approval.
7. **Module roles on a user role** (`security.md`, *Module roles on a user role*): a **Claude step** on
   11.12.2, 11.12.6 and 11.15.0 through `security.mjs user-role-modules`, in a workspace whose
   `autonomous` settings carry a `modelPort`; Josh's Studio Pro step otherwise. Name the user role
   and each module role. A module role **added** is a security change for Josh's approval (who gains
   what); one **removed** is listed plainly. The Administrator and anonymous roles are changed like
   any other.
8. **Deleting, renaming and moving** documents, folders and modules (`studio-pro-authoring/reference/scripts.md`,
   *Delete, rename and move*): a **Claude step** through `restructure.mjs`, in a workspace whose
   `autonomous` settings carry a `modelPort`; Josh's Studio Pro step otherwise. Run `restructure.mjs plan`
   while planning (it changes nothing) and put what it printed in the plan: what is deleted, what goes
   along with it (nothing else used it), each kept dependent and how its reference is fixed, what moves,
   any access change. A `STOP` line is a reference it won't touch (a home page, a layout, a data source):
   put it under *Needs Josh*; `apply` refuses until it's gone. Renaming a module is always Josh's Studio Pro
   step (the model service refuses it; Studio Pro's own rename fixes every reference). A delete or a move to
   another module stops for Josh even with auto-approve.

## A bug: one cause, then the next from what Josh ruled out

**Check the known traps first.** Before forming any hypothesis, read the **Traps** table in the
`studio-pro-authoring` skill (its `SKILL.md`) and search `reference/tested-limits.md` for the
symptom (the widget, property or behaviour that changed: "bold", "styling", "Data grid 2",
"dropped", "timeout", …). Several bugs are things the connection is already known to do, such as
design properties inside a Data grid 2 column being stripped by a write elsewhere on the page.
When a recorded trap matches, it is the first hypothesis: cite the trap and its tested version,
then confirm or rule it out from the live model like any other. When none matches, say so in one
line in **Approach** ("known traps checked: none match") and go on.

For a bug, **Approach** opens with **one** hypothesis for the cause: the specific evidence for it
(the document, the flow step or the data, quoted from a live read, not paraphrased), what would
**disprove** it, and an honest confidence. One, not a list of possibilities to cover every case.

When Josh disagrees, don't try fixes to see what sticks. Say in one line what his disagreement
rules out, form the **next** hypothesis from what is left, with its own evidence, disproof and
confidence, and record the rejected one in the **Decision log** (rejected, and Josh's reason). Each
round narrows the cause; a fix is planned only for a hypothesis Josh accepts or the evidence proves.

## Critique risky plans before Josh reads them

When the tier is **risk surface**, launch one `mendix-agentic:plan-critic` agent on the plan file
before showing it (or, with auto-approve, before going on).
Hand it the plan file's path and nothing else. Put its findings in the plan under **Review → Plan
critique**, each with your verdict (accepted and changed, or rejected and why). Josh then reads one
document, not two. With auto-approve, a critique finding you accept that changes who can see or
change what, deletes data or departs from the approved design is a reason to stop, as above.

## Screen decisions

How a changed screen looks is settled at Gate 1, on its page (`work/gate-1/<TICKET>.html`), at the
design level Josh chose there (levels 3 and 4 run the `design-options` workflow for Gate 1). Gate 2
builds the design he approved; it doesn't design again. Copy the approved design's choices into
the **Decision log** (with the Gate 1 page's path), and any holder attributes, flows or theme
classes it needs into Requirements and Documents. When the plan still finds an open question about
how a screen looks or behaves, it goes back to Josh as a Gate 1 question on that page, never a
guess; do not ask for plan approval, or go on under auto-approve, while one is still open.

## Large changes: segment

For anything a single session would struggle to hold, fill **Segments**: each segment's scope (the
documents it owns; a module's whole domain model is one document), its handoff prompt, its
dependencies, and whether segments run in parallel (disjoint ownership, no contract still being
defined) or in sequence. When in doubt, sequence.

## The shortcut

When nothing in a small change is genuinely open, say "plan: nothing open" and go straight to
building, one approval covering both. **The plan file is still written**, briefly: Gates 4, 5 and
6 read it.

## Then stop

Show Josh the plan's path and a three-line summary (the approach, the review level, anything
needing his decision). Wait for an explicit yes about this plan. Update **Status** to
"Gate 2 approved" when he gives it. With auto-approve and nothing above to stop for, there is no
stop: the one-line note, **Status** "Gate 2 auto-approved", then Gate 3.
