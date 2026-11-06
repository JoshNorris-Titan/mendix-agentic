---
name: gate-2-plan
description: Gate 2 of the mendix-agentic workflow — after Josh approves the Gate 1 reflection, write the plan to a file (requirements, documents touched, approach, decision log, how we'll know it worked, review tier and level), get a fresh-agent critique for risky changes, then stop for approval. Use right after Gate 1 is approved, when Josh says "gate 2" or "plan it", or when picking up a ticket that has no plan file yet.
---

# Gate 2 — plan, then stop

The plan is written to a file so it outlives the session, and so the reviewer at Gate 5 and the
summary at Gate 7 have something to check against. Josh approves the file, not a chat message.

**When the project leaves out this step** (`"plan"` in `workflow.skip`; session start says so),
Gate 1's approval is the go-ahead. Write the plan file anyway, as the build's working notes: the
reviewer at Gate 5, the checks at Gate 6 and the summary at Gate 7 all read it. But don't run the
critic, don't show it to Josh and don't stop: go straight on to Gate 3 (or Gate 4), and say in
one line that the plan step was left out. Copy the approved Gate 1 wording in unchanged as usual.

## Write the plan file

1. **Investigate read-only first**: the live model over the connection for every document the
   change might touch. Disk matches the model on 11.15, but the connection is the source of truth.
   When the change involves accounts, roles or who sees what, also read Project Security (demo
   users, their roles, guest access) and say what is there.
2. **Copy `templates/plan.md`** to `work/plans/<TICKET>.md` in the workspace (no ticket: a short
   kebab-case name and today's date). Fill every section. Keep it short: Josh reads plans, so a
   plan that needs scrolling has failed.
3. **Requirements and documents are the contract.** For a screen, the requirements name the
   widgets, chosen by the project's mode (`node <suite>/lib/settings.mjs standardMendixMode`;
   session start says when it is on). `true`, standard Mendix mode: a table is a Data grid 2 and
   the rest are Mendix's stock and Marketplace widgets (`studio-pro-authoring/reference/pages.md`,
   *Standard Mendix mode*). `false`: the authoring guide's default, a hand-built table
   (`grid-tables.md`) with its holder and data-source flow in the documents list. Number the requirements. List every document
   the change will create, modify or delete. Gate 5's reviewer is handed both lists and checks
   the build against them; anything built outside the list is a finding.
4. **How we'll know it worked**, split three ways: what Claude checks (error check on each
   document; always), what Claude runs (the app via `mendix_app` where allowed, unit tests, a look
   at each changed screen as each affected role), and what needs Josh. A project with
   `tests.unit: false` has no unit tests: plan none, and list the clicks Josh will try instead. Then the **Demo** line:
   what `screen-demo` records (roles, path, one edge case): in the real app when Gate 5 closes, or
   where the project's `screenDemo.target` says (the mirror at Gate 3, dev after the deploy), or
   "none" when nothing a user sees changes.
5. **Set the review tier and a first review level** from the documents list. The level is
   picked again when the build ends, from what was actually built (`gate-4-build`); this one is
   the forecast. Take the highest tier any document hits:
   - **cosmetic** (layout, styling, captions, widget names; no logic, data, security, constant or
     data source) → level 1–2;
   - **logic** (microflows, entities, attributes, associations, pages with data sources,
     enumerations, Java/JS actions) → level 2–3;
   - **risk surface** (security, access rules, role grants, scheduled events, constants,
     Marketplace modules, anything cross-module, money paths) → level 4–5, and name the angles.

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
before showing it, unless the project turns the critic off (`"review": { "planCritic": false }`;
then say in one line that the plan had no critique). Hand it the plan file's path and nothing else. Put its findings in the plan
under **Review → Plan critique**, each with your verdict (accepted and changed, or rejected and
why). Josh then reads one document, not two.

## Screen decisions: /design-options

When the plan has an open question about how a screen element should look or behave, and words
will not settle it, offer `/design-options` (or run it when Josh asks). It runs the
`mendix-agentic:design-options` workflow (3–5 genuinely different designs), builds a local
comparison page in `work/design-options/` and opens it. Josh's pick goes in the **Decision log**
like any other decision, with the other options and the page path under Alternatives, and any
holder attributes, flows or theme classes it adds go into Requirements and Documents. Do not ask
for plan approval while a design pick is still open.

## Large changes: segment

For anything a single session would struggle to hold, fill **Segments**: each segment's scope (the
documents it owns; a module's whole domain model is one document), its handoff prompt, its
dependencies, and whether segments run in parallel (disjoint ownership, no contract still being
defined) or in sequence. When in doubt, sequence.

## The shortcut

When nothing in a small change is genuinely open, say "plan: nothing open" and go straight to
building, one approval covering both. **The plan file is still written**, briefly: Gate 5 and
Gate 7 read it.

## Then stop

Show Josh the plan's path and a three-line summary (the approach, the review level, anything
needing his decision). Wait for an explicit yes about this plan. Update **Status** to
"Gate 2 approved" when he gives it.
