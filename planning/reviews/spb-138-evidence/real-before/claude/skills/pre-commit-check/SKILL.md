---
name: pre-commit-check
description: Gate 5 of the WebCoQuote ticket loop — the sweep that runs after the review and before Josh commits from Studio Pro. Finds which unit tests the change invalidated, which docs it made wrong, and what tests are missing for the new work, then fixes or writes them. Use when the user says "pre-commit check", "/pre-commit-check", "check before commit", "what did I break", or Gate 5 starts.
---

# Pre-commit check

**Gate 5.** It answers three questions about a change that is built and reviewed but not yet
committed:

1. **Which tests does this change invalidate?**
2. **Which docs does it make wrong?**
3. **What new work has no test?**

Slimmed from Titan Time's version: no e2e layer and Mirror checks (`npm run gate` in `ui\`) run as CLAUDE.md Gate 5 step 0, before this skill.

**This project has no unit tests, by decision (Josh, 2026-10-15).** Checks A and C below do not
apply: report `TESTS INVALIDATED none (no unit tests on this project)` and `TESTS WRITTEN none (by
decision)`, never write a test, and never propose installing a test module. Instead, list the
specific clicks Josh should try in the running app to prove the new behaviour.

## Before anything: what state is the model in?

| State | How you know | What it means |
|---|---|---|
| **Unsaved** | MCP edits made, `git -C "C:/Users/Josh/Mendix/WebCoQuote/Sales-main" status` shows no `mprcontents/` churn | Every disk read (`mxcli`, catalog, `git diff`) describes the **previous** model. Say so. |
| **Saved, uncommitted** | `mprcontents/*.mxunit` modified in `git status` | Full check available. |

You never save and never run. When a step needs a save (lint) or a run (unit tests), ask Josh
for Ctrl+S / F5 and report the step as *not run* until he has.

## Check M — the change set

Establish what actually changed, from your own record of this session's `ped_*` /
`pg_patch_page` calls first (the only source that sees unsaved work), then
`git -C "C:/Users/Josh/Mendix/WebCoQuote/Sales-main" status --short` and, once saved,
`mxcli diff-local -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" --format struct`.

## Check A — tests the change invalidated

If the app has a unit-test module (look for `UT_` microflows or the `UnitTesting` marketplace
module via `list_modules`):

```bash
mxcli callers -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" <Module>.<ChangedFlow> | grep "UT_"
mxcli refs    -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" <Module>.<ChangedEntity> | grep "UT_"
```

(disk-based — stale until saved; run `REFRESH CATALOG FULL` first if saved.) For each test hit,
read it live with `ped_read_document` and classify:

- **BROKEN** — references something the change removed or renamed. Fix it.
- **STALE** — asserts old behaviour. Update it to the new behaviour.
- **BLIND** — passes a literal where the changed logic would supply the value, so it is green
  whatever the change does. Fix it so it can fail.
- **OK** — still proves what it should.

No unit-test module yet: write "none exists" and go to Check C.

## Check B — docs the change made wrong

Grep `CLAUDE.md`, `docs/` and the elements' `Documentation` properties for the names of
everything that changed. A doc that now lies gets corrected. Per-element prose belongs in the
element's `Documentation` property, not a file.

## Check C — missing tests (write them without asking)

For each new or materially changed flow, entity rule or validation, write a unit test **unless**
it would be blind (a test that cannot fail). Rules:

- Tests are microflows authored over MCP like any other change: `ped_get_schema`, create,
  `ped_check_errors` clean. They stay **unsaved**; tell Josh they are UNPROVEN until he presses
  Ctrl+S and F5 and runs the suite.
- Follow the existing test module's naming; if there is none, propose the module and naming in
  one line before creating the first one — that is a convention Josh sets.
- Assert on the outcome the ticket asked for, not on the implementation's shape.

Docs gaps (new behaviour nobody documented) are Josh's pick — list them, don't write them.

## Lint

`mxcli lint -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" --exclude System` reads the **last saved** model, so it
needs Josh's Ctrl+S first. If he hasn't saved, ask; otherwise report *not run*. Fix every finding
on an element this change touched. Rules and accepted findings: `.claude/lint-rules/README.md`.

## Output

```
STATE      saved | UNSAVED
CHANGE SET <element> <new|modified|deleted> — <one line>

TESTS INVALIDATED   (say "none" explicitly — blank reads as unchecked)
  BROKEN <test> — <why>
  STALE  <test> — asserts <old>, should assert <new>
  BLIND  <test> — green regardless of this change
  OK     <test> — <what it still proves>

DOCS MADE WRONG     (say "none" explicitly)
  <doc> — <what is now wrong> — fixed | needs Josh

TESTS WRITTEN
  <test> — asserts <x>; check_errors clean; UNPROVEN until F5 + suite run

LINT   clean | N findings | not run (needs Ctrl+S)
```

Report honestly: anything that fails, was never run, or could not be checked is its own line
with the output, never folded into a summary.

## What this skill does not do

- No saving, no running the app, no `git commit` / `git push` — Josh does those.
- No fixing review findings — that was Gate 4.
- No ticket summary — that is Gate 6.
