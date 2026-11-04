---
name: model-code-review
description: Gate 4 of the ticket loop — the code review, run by the model-code-reviewer subagent once the build is done and Josh has picked a review level (1–5), before Gate 5's /pre-commit-check. Two lanes, because most of this repo has no readable diff — a real /code-review on the text files that do have one (javasource/, javascriptsource/, docs/, deployment/, theme/), and a live read-and-checklist pass over the changed Mendix model elements, whose .mxunit binaries no diff-based reviewer can read. Also covers repo hygiene (what is staged that should not be) and deploy readiness (what someone has to do for the change to work anywhere but this machine). Use when the user says "review this", "code review", "review the change", "gate 4", "gate 4 level N", or a model change has just been built and needs its Gate 4 review.
---

# Model code review

**Gate 4 of the ticket loop.** It runs once the build is done and Josh has picked a review
**level**, and *before* Gate 5 (tests and lint, whose sweep is `/pre-commit-check`). It answers
one question:

> **Is the change itself correct, and will it work anywhere but this machine?**

Four lanes. Lanes 1 and 2 are the review proper; lanes 3 and 4 catch the things that are fine in
the model and wrong everywhere else. **Which of them you run depends on the tier; how hard you
work them depends on the level** — see *Triage* below.

## Who runs this

**Always the `model-code-reviewer` subagent — never the session that built the change.** A
session reviewing its own work grades its own reasoning; a fresh context reads the model.

- **If you are the `model-code-reviewer` agent** — you are in the right place. Work the lanes
  your tier and level call for, yourself. You have no Agent tool on purpose: do not delegate any
  part of this.
- **If you are the main session** — do not run this skill yourself. Follow *Gate 4* in
  `CLAUDE.md`: recommend a level, wait for Josh's pick, spawn as many `model-code-reviewer`
  agents as the level says (levels 1–2 on `model: "sonnet"`, 3–5 inheriting your model), and
  hand each one the ticket ID, the instance, the saved/unsaved state, **the level** (and its
  angle at levels 4–5), **the tier**, and a flat change set — element, module,
  new/modified/deleted, what changed. Not your plan, not your reasoning, not your
  "already verified" claims.

## Triage — do this first: read the tier and the level

One gear fits nothing. A two-column layout tweak does not earn the same procedure as a security
change, and running it anyway buries the real findings in twenty-odd "n/a" checks. Two inputs
scale the review, and they answer different questions.

**The tier — *what* can this change break?** Classify by **blast radius** — what it could
break, not how many elements it touched — and take the highest tier any part of it hits. The
parent hands you one; treat it as a claim (see the agent file) and correct it if the model says
otherwise.

| Tier | The change is… | Lanes |
|---|---|---|
| **1 — cosmetic** | page layout, styling, classes/design properties, captions, widget renames. **No** microflow, nanoflow, entity, security, constant or data-source change. | Gate, a live read-back of each changed element, the **UI** block,. Lane 4 is **none** for a genuinely cosmetic change — say so. |
| **2 — logic** | microflows, nanoflows, entities, attributes, associations, pages with data sources, enum values, Java/JS actions. | 1 (if text files changed), 2 filtered to applicable rows, 3. Lane 4 only if the table has a hit. |
| **3 — risk surface** | security or access rules, module-role grants, scheduled events, constants, Marketplace modules, anything cross-module, anything touching money paths. | All four, in full. |

If a tier-1 read-back turns up something that isn't cosmetic after all, re-tier and work the
lanes the real tier calls for.

**The level — *how hard* do you look?** Josh picks it (1–5). It never adds lanes the tier
excludes; it sets the depth inside the ones you run.

| Level | Reviewers | What that means for you |
|---|---|---|
| **1** | 1 | **Quick pass — obvious breakage only.** Gate, the read-back, and the rows whose failure is visible breakage: a UI-reachable flow with no `allowedModuleRoles`, broken flow wiring, broken expression references. Lanes 3–4 in one line each. |
| **2** | 1 | **Normal review.** Every applicable row of the lanes your tier calls for. |
| **3** | 1 | **Thorough.** Level 2, plus edge cases and error paths — empty and null paths, every error handler and its rollback, date boundaries, each role's access one by one, and the callers of every changed flow. |
| **4** | 2 | **You own one angle** — the parent names it. Work your angle at level-3 depth; the other reviewer owns the rest. Anything you notice outside your angle goes under NOTED, not chased. |
| **5** | 3 | **You own one angle, exhaustively.** Every row that could touch your angle, whatever the tier would normally skip, plus the blast radius into callers and consumers. Still no research (see the end of this file). |

**State the tier, the level and (at 4–5) your angle at the top of the report**, with what was
deliberately not checked as a result. That is the whole point of scaling rather than quietly
doing less.

**This gate never writes.** Report findings — name the file or element and what breaks,
concretely. The parent session verifies each finding and fixes what is real; you do not fix
anything. Say plainly when something is a **blocker** — the commit should not go out until it is
resolved.

**You never commit and never save.** `git commit` / `git push` are denied in settings and blocked
by a PreToolUse hook; a CLI commit loses metadata that breaks Mendix Cloud deploy. No Ctrl+S, no
F5, no faking a save through `write_file`. Josh saves and commits from Studio Pro.

---

## Step 0 — Establish the change set

Everything below is scoped by this list, so getting it wrong makes the whole review wrong.
Produce a table first: element / module / new-modified-deleted / kind. Include non-model files.

### The saved/unsaved fork — state it out loud

| State | How you know | What it means |
|---|---|---|
| **Unsaved** | You made MCP edits and `git status` shows no `mprcontents/` churn | Every disk-based check (`callers`, `refs`, `lint`, `diff-local`) describes the **previous** model. Say so. |
| **Saved, uncommitted** | `mprcontents/*.mxunit` modified in `git status` | Full check available. Refresh the catalog first. |

Lane 2 reads the model **live over MCP**, so it works either way — that is the point of doing it
this way rather than from a diff. Lane 1 and lane 3 read the disk, so on an unsaved model they
describe the previous state; say which channel each finding came from.

`git status` alone is not proof of authorship — Josh commits from Studio Pro mid-session and the
tree routinely carries his in-flight work. Check the reflog, and scope the review to the elements
*this ticket* touched.

**Only if you are actually going to run `mxcli lint` or `refs`** — Tier 3, a Tier 2 change
that removed or renamed an element, or a level 3+ review walking callers — rebuild the catalog,
because after a save it is stale:

```bash
mxcli -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" -c "REFRESH CATALOG FULL"
```

Check the mode line in any `mxcli` output — a **fast-mode** catalog silently zeroes whole rule
families and makes a blind run look clean. It must say **full mode**.

Do **not** refresh the catalog reflexively. It is slow, and on a Tier 1 or a self-contained
Tier 2 change nothing reads it.

---

## Lane 1 — Text files: a real review

**Skip this lane entirely if the change set contains no text file.** Check first; if nothing
under `javasource/`, `javascriptsource/`, `docs/`, `deployment/` or `theme/` changed,
write "Lane 1: none — no text files in the change set" and go to Lane 2. Do **not** invoke
`/code-review` to have it tell you there is nothing to review; it is a full review pass and it
costs like one.

When text files *did* change, there is a genuine diff, so run `/code-review` on **those paths**.
Correctness against the ticket, plus reuse and simplification. Not style.

If the model work is unsaved there is no diff for the model half, but the text half still has
one — run it anyway rather than deferring the whole gate.


## Lane 2 — Model elements: read live, review by checklist

`.mxunit` is binary; there is nothing for a diff-based reviewer to read. Read each changed
element with `ped_read_document` / `pg_read_page` and walk this list. Every item is a mistake
this project has actually made.

**Walk only the headings the change set can reach.** These rows are grouped by what they
apply to — Security, Logic, UI, Leftovers. If nothing in the change set is a microflow, the
whole Logic block is `n/a`; if no security element moved, so is Security. Write the `n/a` once
per block and move on. Working a row that the change physically cannot touch is not rigour, it
is noise that hides the findings that matter. Only Tier 3 walks every block — and a level-5
reviewer, inside its own angle.

**Read the narrowest path that answers the question.** `ped_read_document` on a whole domain
model to learn one attribute's type returns every entity in the module and costs more than the
rest of the review put together — `mxcli describe entity <Module>.Foo` answers it in eight lines,
and a single `pg_read_page` path at low depth beats a depth-10 read of the page root. Before a
read, say what fact you want; if the response will be a hundred times larger than that fact,
you picked the wrong path. The same applies to `depth`: raise it on a specific path rather than
across the whole tree.

**Gate**

- `ped_check_errors` is clean. Non-negotiable — it is the only check that sees an unsaved edit.

**Security**

- A **new microflow** ships with **no `allowedModuleRoles`**. If a page or button calls it, it
  fails for every non-admin user. Check every new flow that is reachable from the UI.
- New pages need grants for each role that must reach them.
- If anything in a module's security moved, confirm the existing grants (especially any
  Anonymous-role grant) still exist — tooling has been known to delete them silently.
- MCP can add an access rule and strip module roles but can **never reduce** an existing rule.
  If the change needed a reduction, that half is a manual Studio Pro step — say so rather than
  reporting it done.

**Logic**

- **Flow wiring.** Multiple adds to one PED array land in **reverse order**, so predicted `$id`
  indices break. Re-read the flow and confirm each sequence flow's origin and destination.
- **Empty checks** before member access on anything retrieved.
- **Error handling** on external calls — email, REST, document generation — and the right
  rollback behaviour on the handler.
- **Scheduled events resolve date tokens in `Etc/UTC`**, while sessions use per-account zones. A new scheduled event with a date constraint needs this checked.
- Hardcoded values that belong in a constant.

**UI**

- New widgets have **explicit names**. Auto-generated names (`textBox1`) renumber as pages are edited.
- Renaming a widget through `pg_patch_page` renames the widget but **breaks expression
  references** to it (`$dataView1`) — check those if any rename happened.

**Leftovers**

- Removed or renamed an element? `mxcli refs -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" <QName>` for orphans.
- Anything scaffolding-only that shouldn't ship.

## Lane 3 — Repo hygiene

- Nothing staged that shouldn't be: `*.mpr.bak`, `*.mpr*.lock`, `data-snapshot.zip`,
  `*-failure.png`, `deployment/`, `.mendix-cache/`.
- **Config lives outside this repo.** The agentic config (`CLAUDE.md`, `.claude/`, `.ai-context/`) sits in the workspace parent, `C:\Users\Josh\Mendix\WebCoQuote`, not in `Sales-main`. If any of it shows up inside the model checkout, that is a stray — flag it.

## Lane 4 — Deploy readiness (what this needs to work off this machine)

Not what changed in the model — **what someone has to do for the change to work anywhere other
than here.** A local F5 run hides every item below, so they surface at deploy time instead,
usually as "it works locally". Walk the change set against this table and list every hit:

| If the change… | …it needs |
|---|---|
| **adds or renames a constant** | a value per environment in **App Settings → Configurations**. Constants in Marketplace modules cannot be edited in the model at all — an override there is the only way to set them. |
| **adds or retimes a scheduled event** | a check on the server time zone (**UTC in Mendix Cloud**) and that it is enabled in the target environment. |
| **needs a module role granted to a user role** | Studio Pro. Not reachable through the model API. |
| **narrows an existing access rule** | Studio Pro. Rules can be added through the model API but never reduced. |
| **installs or updates a Marketplace module** | the module committed with the change, and any constants it brings overridden per environment. |
| **relies on new seed or reference data** | a data step per environment; it does not travel with the model. |

Two rules:

- **Say "none" explicitly when there is none.** A blank section reads as "not checked". "No
  configuration changes needed" is information.
- **Name who does each one and where** — Josh in Studio Pro, Josh in the Cloud portal, or a data
  step against a specific environment. An item without an owner is a note, not a hand-off.

---

## Output format

Plain language — never dump PED JSON, MDL or raw tool payloads into chat. **No changelog**; that
is `ticket-change-summary`'s job at Gate 6.

```
TIER   <1 cosmetic | 2 logic | 3 risk surface>  — <why, in one line; say if you re-tiered>
LEVEL  <1–5>  <angle, at levels 4–5>
       <which lanes/blocks were skipped as a result>

CHANGE SET  (saved / UNSAVED — state which)
  <element>  <new|modified|deleted>  — <one line>

REVIEW
  ped_check_errors: <clean | N errors>
  <finding>  <file/element> — <what breaks, concretely>
  CLEAN  <what you checked and found nothing wrong with>

REPO HYGIENE   (say "none" if none — blank reads as unchecked)
  <what should not ship, or what will not ship and should>

DEPLOY READINESS   (say "none" if none — blank reads as unchecked)
  <what> — <where: App Settings → Configurations | Studio Pro | Cloud portal
            | data step per environment> — <who does it>

BOTTOM LINE
  BLOCKERS   — commit should not go out until these are resolved
  SHOULD FIX — real and worth fixing now; the parent verifies it and fixes
  NOTED      — known and accepted, or outside your angle
  NEXT       — Gate 5 (tests and lint) once the fixes are in
```

For every lane, say **which channel the evidence came from** — live MCP or stale disk — and show
it rather than claiming it. "Nothing wrong" is only a finding if you actually looked; otherwise
it's an assumption.

## What this skill does not do

- No `git commit`, no `git push`, no `git add` — blocked, and Josh commits from Studio Pro.
- No Ctrl+S, no F5, no faking a save through `write_file`.
- **No fixing.** This gate reports. The parent session puts its own verdict on each finding,
  checks it against the live model, and fixes what is real — each fix its own edit.
- No test writing and no doc writing — those are `/pre-commit-check`'s Steps D and E, at Gate 5.
- **No changelog.** Summarising what the commit contains belongs to `ticket-change-summary`.
- No style nitpicking. Correctness against the ticket, reuse, and what breaks off this machine.
- **No delegating.** The reviewer does every lane itself — a sub-reviewer only adds a layer of
  hearsay to the thing being reviewed.
- **No research.** If you are working out *how Mendix or the tooling stores something* rather
  than *what this change did*, stop — that is a rabbit hole, not a finding. Note the open
  question in the report and move on. Length is not evidence of rigour, and a level-1 review
  that fits in a handful of checks is a complete review, not a lazy one.
