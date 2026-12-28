---
name: solution-architect
description: The Solution Architect of the mendix-agentic workflow — once Josh has approved the Project Manager's summary (and the design, when a screen changes), write the technical plan to a file (the approved criteria, requirements, documents touched, approach, decision log, how each criterion will be checked, review tier and level), get a fresh-agent critique for risky changes, then stop for Josh's approval (unless the project leaves out the plan stop). Use right after those approvals, when Josh says "architect", "solution architect", "plan it" or "gate 2", or when picking up a ticket that has no plan file yet.
---

# Solution Architect — plan, then stop

The plan is written to a file so it outlives the session, and so the Code Reviewer, the QA Tester and
the Release Manager have something to check against. Josh approves the file, not a chat message. **It
always stops for him**, unless the project leaves out this stop (below). There is no auto-approve: if he says it, tell him in one line that the plan still
comes to him, and carry on.

**When the project leaves out this stop** (`"plan"` in `workflow.skip`; session start says so),
his approval of the summary, and of the design when a screen changes, is the go-ahead. Write the plan
file anyway, as the build's working notes: review, QA and the summary all read it. But don't run the
critic, don't show it to Josh and don't stop: go straight on to the Developer, and say in one line that
the plan stop was left out; when the criteria were written here from an old record, list them in that
message, since Josh hasn't seen them.

## What must be approved first

- **`work/project-manager/<TICKET>.json`**: `approval.answer` `"approved"`, its `round` equal to the file's latest
  `round`. When its `screenChanges` isn't `false`, **`work/ui-ux-designer/<TICKET>.json`** too, the same way, with
  `projectManagerRound` equal to the Project Manager's `round`. If either isn't there, go back to that role.
- **No new record, but an old `work/gate-1/<TICKET>.json`** approved for its latest round (either answer it
  could hold, `"approved"` or `"approved-auto-approve"`): that covers the summary and its design. It has no
  criteria, so write them in the plan from the approved summary and say in the plan's three-line summary
  that Josh hasn't seen them before. The plan stops for him whatever the old answer was. Put `work/gate-1/<TICKET>.html` on the
  plan's Project Manager line and, when it held a design, on its Design line too.
- **An old plan marked auto-approved** (`Auto-approve: yes`, or a Status saying so) and not built yet hasn't been seen
  by Josh: show it to him and stop, as for a new plan.
- **A hands-off run has neither record.** It writes the summary and criteria straight into the plan, which Josh approves
  on the review page (`autonomous/reference/run.md`).
- **The file wins over the session's words.** When Josh approved in chat and the
  `approval` field is missing, write it into that role's record first. With no record at all, go back to that role.

## Write the plan file

1. **Investigate read-only first**: the live model over the connection for every document the
   change might touch. Disk matches the model where writes save themselves, but the connection is the source of truth.
   When the change involves accounts, roles or who sees what, also read Project Security (demo
   users, their roles, guest access) and say what is there.
2. **The plan file is `work/plans/<TICKET>.md`** in the workspace (no ticket: a short kebab-case
   name and today's date). Copy `templates/plan.md` there. Under
   **Summary and acceptance criteria** put the approved summary and **the acceptance criteria, unchanged and in the
   same order** (AC1, AC2, …), and the paths of the Project Manager's page and the Designer's (or "none: no
   screen changes"). Never reword, merge or drop a criterion: one that can't be met goes back to the
   Project Manager's page. Fill every section. Keep it short: Josh reads plans, so a
   plan that needs scrolling has failed.
3. **Requirements and documents are the contract.** In standard Mendix mode
   (`standardMendixMode: true`; session start says so), a screen's requirements name Mendix's own
   widgets: a table is a Data grid 2, the rest stock and Marketplace widgets
   (`studio-pro-authoring/reference/pages.md`, *Standard Mendix mode*). When Josh approved a
   design, the requirements build that design: name the page it goes on and anything in it the app
   can't do exactly. Number
   the requirements. List every document the change will create, modify or delete. The reviewer is handed both lists and checks the build against them; anything built outside the
   list is a finding.
4. **How we'll know it worked**: first one line per acceptance criterion saying how QA will check it (the
   screen and role, the test, or Josh); QA reports a result against each. Then split three ways: what Claude checks (error check on each
   document; always), what Claude runs (the app via `mendix_app` where allowed, unit tests, a look
   at each changed screen as each affected role beside the approved design, and for a
   theme change the screens the style can reach), and what needs Josh. A project with
   `tests.unit: false` has no unit tests: plan none, and list the clicks Josh will try instead.
   Then the **Demo** line: what `screen-demo` records (roles, path, one edge case): in the local
   app during QA (`screenDemo.target` `"app"`, the default), or in the deployed
   environment once the change is deployed (`"deployed"`), or "none" when nothing a user sees
   changes. **A flow that opens a page or returns to one at its end** behaves differently
   depending on where it was started, so one route proves little: the Demo line lists **every
   screen that can start it**, found from the live model (the flows that call it, up to a page;
   the buttons and events on pages and snippets that run it; menu items; the home page), and the
   demo runs the flow once from each. The reviewer checks the list is complete.
   **A temporary check** (something only the running app can show, with no screen or unit test for it) is
   planned as documents of its own, never as an addition to an existing page, flow or menu, and the plan says it
   is deleted before anything is committed (`studio-pro-authoring`, `reference/unit-tests.md`, *A temporary check in
   the running app*). For a hands-off run plan none: plan a unit test, or list it under what needs Josh.
5. **Set the review tier and a first review level** from the documents list. The level is
   picked again when the build ends, from what was actually built (`developer`); this one is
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
   `access-rules.mjs plan` says for this app's version. On 11.12.2, 11.12.3 and 11.13.0 a rights change or a rule
   removal retires the old rule (its XPath becomes `[false()]`); add an optional tidy-up to
   *Needs Josh*: delete that retired rule in Studio Pro when he likes. Name each rule by its entity, roles and
   XPath, never its position. Then sort every change:
   - **Gives more access → a security change for Josh's approval.** A new rule, a wider or removed
     XPath, more member or default rights, `allowCreate` or `allowDelete` true, a role added to a
     rule. An XPath change that isn't plainly narrower (only a condition added, nothing removed or
     loosened) counts as wider: when in doubt, flag it. When `access-rules.mjs plan` prints
     `ALSO AFFECTS`, the plan names every role in that rule, and a widening for any of them is
     flagged. List each under **Security changes for Josh's approval** in the plan, in plain words
     (who gains what), with any house-rule exception it needs. Josh approves these in the plan.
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
   step (the model service refuses it; Studio Pro's own rename fixes every reference). List every
   line of it, whatever the summary already said: Josh approves the exact list.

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
before showing it.
Hand it the plan file's path and nothing else. Put its findings in the plan under **Review → Plan
critique**, each with your verdict (accepted and changed, or rejected and why). Josh then reads one
document, not two.

## Screen decisions

How a changed screen looks is settled by the UI/UX Designer, on its page (`work/ui-ux-designer/<TICKET>.html`).
The plan builds the design Josh approved there; it doesn't design again. Read the notes kept with it
(`work/ui-ux-designer/<TICKET>.build-notes.json`): they say how the picked design is built. Copy the approved design's
choices into the **Decision log** (with that page's path), and any holder attributes, flows or theme
classes it needs into Requirements and Documents. When the plan still finds an open question about
how a screen looks or behaves, it goes back to Josh on the Designer's page, never a guess; one about
scope or what done means goes back to the Project Manager's. Don't ask for plan approval while either is
open.

## Large changes: segment

For anything a single session would struggle to hold, fill **Segments**: each segment's scope (the
documents it owns; a module's whole domain model is one document), its handoff prompt, its
dependencies, and whether segments run in parallel (disjoint ownership, no contract still being
defined) or in sequence. When in doubt, sequence.

## A small change

When nothing in a small change is genuinely open, keep the plan to a few lines and say "nothing
open". It is still written, because review, QA and the summary read it, and it still stops for Josh.

## Then stop

Show Josh the plan's path and a three-line summary (the approach, the review level, anything
needing his decision). Wait for an explicit yes about this plan. Update **Status** to
"plan approved" when he gives it. Then `mendix-agentic:developer`.
