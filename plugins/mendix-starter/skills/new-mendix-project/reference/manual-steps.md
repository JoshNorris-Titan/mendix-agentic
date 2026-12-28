# Josh's Studio Pro steps: two sittings

Everything the connection cannot do, gathered so Josh sits down twice instead of being
interrupted through the run. Each item's exact shape is known before the run starts, so the
lists are written in full up front. Claude checks every item itself (over the connection, or
from the model files on disk with the suite's `studio-pro-authoring/scripts/read-unit.mjs`) and never asks
Josh "is it done?".

- **Sitting A** goes out as soon as the modules, folders and roles exist (end of step 4's role
  part, a few minutes into the run). Claude writes it to `work/studio-pro-checklist.md`, opens it
  in VS Code, and carries on with everything that does not depend on it.
- **Sitting B** goes out at the end as `work/handoff.md`: the fixed items below, plus every item
  parked during the run.

Claude fills `<Theme>`, `<short>` and the role names from the resolved defaults before writing
either file. Each item says how Claude checks it; Josh does not report back item by item. He
says "done" once, or Claude notices on its next check.

## Sitting A: about 15 minutes, at the start

| # | In Studio Pro | Exact shape | Claude checks it by |
|---|---|---|---|
| A1 | Delete the new-app leftovers | Set the home page to `Core.Entry` if it exists, otherwise any page; delete module `MyFirstModule` and the re-test module (`ZZ_ConnTest`) | `list_modules` |
| A2 | Delete the template `User` user role | App Security → User roles. Business roles were created fresh; roles cannot be renamed over the connection | reading Project Security |
| A3 | Theme module as UI resources, last in order | Right-click `<Theme>` → *Mark as UI resources module*; App Settings → Theme → module order: `<Theme>` last | the served `theme.compiled.css` after the first run (`compile-theme.mjs`) |
| A4 | Java action `Core.JA_GetApplicationRootUrl` | Folder `998. Configuration`; no parameters; returns String | `ped_read_document` |
| A5 | Java action `Core.JA_GetObjectKey` | Folder `993. Change Log`; type parameter `RecordType`; parameter `Record` of type parameter `RecordType`; returns String | `ped_read_document` |
| A6 | Java action `Core.JA_TestProof_Register` | Folder `995. Unit Tests`; no parameters; returns Boolean | `ped_read_document` |
| A7 | JavaScript action `<Theme>.JS_FocusMain` | No parameters; returns Nothing | `/jsactions/<theme>/actions/JS_FocusMain.js` exists (Claude then writes its body) |
| A8 | Nanoflow `Core.NACT_FocusMain` | Folder `905. Navigation`; one activity: *Call JavaScript action* `<Theme>.JS_FocusMain`; allowed roles: every Core role | `read-unit.mjs` on the nanoflow (call target and roles) |
| A9 | The four layouts | `Layout_Main`, `Layout_Plain`, `Layout_Popup`, `Layout_ModalPopup` in `<Theme>`, trees exactly as `scaffold-theme/reference/layouts-and-pages.md` | `read-unit.mjs --layout` against that spec; every difference reported in one list |
| A10 | Admin password | App Security → Administrator → password set to the local value from the defaults (`1` unless overridden) | a browser sign-in after the first run |

Order inside the sitting does not matter, except A7 before A8 and A8 before A9.

**A4 to A6 are Josh's only where Claude can't make them** (`scaffold-core-module/reference/java-helpers.md` has the rule). Where the
connection has the tool `compile_java`, Claude has made all three before this sitting, and the checklist leaves those rows out; the other
items keep their numbers. A single one whose create was refused keeps its row; there, a connection with no `ped_read_document` is
checked with `(read (JavaActions$JavaAction Core.<name> :depth 3))`. Everywhere else all three rows stay as they are above. Once the actions exist
and the app has been built once, Claude writes the user code between `BEGIN USER CODE` / `END USER CODE` from the templates.

## Sitting B: one handoff at the end

When you say Sitting B is done, save in Studio Pro first: the final pass may need to close and reopen
it (only after you confirm it is saved, and never by force).

| # | In Studio Pro | Exact shape | Claude checks it by |
|---|---|---|---|
| B1 | Paste the two private values | App Settings → Configurations → Default → Constants: `UnitTesting.RemoteApiPassword` from `.claude/state/unittest-password`; `Core.CONST_TestAccountPassword` from `.claude/state/test-account-password` (Claude opens both files in VS Code) | the unit-test run authenticates; the seed flow signs in |
| B3 | Update security, only if the error check flags "entity access out of date" | Domain model of each listed module → *Update security* | the whole-app error check (below; `mx check` flags it as `CE0066`) |
| B4 | Update all widgets, only if flagged | App → *Update all widgets* | the whole-app error check (below; `mx check` flags it as `CE0463`) |
| B5 | Delete the Administration module | After the account pages exist (6b) | `list_modules` |
| B6 | Every parked item | One row each, added during the run: the exact action and how Claude checks it | as written on the row |
| B7 | Best Practice Recommender | Look at the pane; anything left goes into `docs/security.md` as an accepted exception or a fix | Josh's word (no tool reads it) |
| B8 | Commit | The next session commits through the suite's `version-control` skill, when Josh is happy | `/version-control/status.json` |

There is no B2 any more: Claude creates the scheduled event `ChangeLog_Prune` itself with the suite's
`jobs.mjs` (`scaffold-core-module` step 6, `scaffold-core-module/reference/scheduled-jobs.md`). The other
numbers stay as they were, so every mention of B1 or B5–B8 still holds. Setup has what `jobs.mjs` needs (SPB-097):
step 1 reopens Studio Pro once with the model service (`revive.mjs --model-service`) and records setup's write
approval (`setup-approval.mjs start`). Only if `jobs.mjs` is still refused (the model service couldn't be started,
or the approval ran out and couldn't be renewed) is the event parked as a B6 row.

After Josh says Sitting B is done, Claude's final pass. First setup's approval is renewed
(`setup-approval.mjs start`) and the model service checked, so a parked event can be made now:
`revive.mjs --model-service --dry-run`. If it says Studio Pro would be closed (Josh opened it himself
and it lacks the service), Claude asks Josh to confirm his Sitting B work is saved, or to close Studio
Pro himself, and waits for his answer: Sitting B edits may be unsaved, and this is the one question the
final pass asks. Only then `revive.mjs --model-service --no-force`, which asks Studio Pro to close and
never force-stops it. If it couldn't close Studio Pro, it exits 1 and says "studiopro pid <pid> didn't
close when asked (a save prompt, or someone still working in it); nothing was force-stopped or reopened.
Hand it to Josh: answer Studio Pro's save prompt (Discard closes it; with no prompt showing, close it
by hand), then run this again". The cause is usually Studio
Pro's own save prompt, with the close still pending behind it: Claude asks Josh to answer it. Discard
closed Studio Pro by itself (proven on 11.12.6, SPB-097); Save does too (seen on 11.17.0, SPB-303); Cancel
leaves it open. If no prompt is showing, Josh finishes what's open in Studio Pro and closes it himself.
Then Claude runs `revive.mjs --model-service --no-force` again, which opens it with the model service; if
Studio Pro is still open, that run says so again and Claude hands it back to Josh.
Then: the whole-app error check (below), app
run (`app-run.mjs --restart`), unit tests (`run-unit-tests.mjs`), and a browser sign-in as the admin
and as one test account. The result goes in `work/setup.md`, and `setup-approval.mjs end` closes setup's approval (and removes the mark step 1's `begin` made).

## The whole-app error check

Every "whole-app `ped_check_errors`", "whole-app error check" or "`ped_check_errors` with no filter" in
the starter means this. The form depends on what the connection takes, never on a version number: look at its tools, and at `ped_check_errors`'s own input schema:

- **It has `lisp_run_script` and no `ped_check_errors`:** the script `(check-errors)` with neither filter, in a call of its own
  after the last write (the suite's `studio-pro-authoring/reference/studio-pro-11.17.md`).
- **`ped_check_errors` takes `filters`:** call it with no filter (`{}`).
- **`ped_check_errors` takes `documents`:** there is no whole-app form over the connection (`{}` and
  `filters` are input errors, and `documents: []` answers `No errors found.` having checked nothing).
  Run `mx check` on the saved model instead (SPB-075):
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/mx-check.mjs`.
  `CLEAN` (exit 0) is the **saved** model clean, nothing more: an edit not yet saved in Studio Pro
  isn't in it, Josh's own included (also where the connection's writes save themselves), so everything must be saved first (Josh confirms
  his Sitting B work is saved before the final pass). `ERRORS n` (exit 1) lists every error with its code; it
  names B3 for `CE0066` (entity access out of date) and B4 for `CE0463` (a widget's definition
  changed). Exit 2 is not a pass: read its line. `NOT SAVED` (only where a write doesn't save itself) means a connection write the hooks
  recorded, a project-level one such as a settings change included, came after the last save
  `save-app.ps1` confirmed: save (`skills/autonomous/scripts/save-app.ps1 -Mpr <the .mpr> -StateDir
  <workspace>\.claude\state`, never ask Josh), then run it again. If `save-app.ps1` answers `not confirmed`
  because File > Save All is greyed out (nothing unsaved), run `mx-check.mjs --saved-confirmed`; any other
  `not confirmed`, use the fallback below. Never pass `--saved-confirmed` otherwise. That guard sees only
  the connection writes the hooks recorded, not script or hand edits, so its silence doesn't prove the
  model is saved; the script's `NOTE` line says so. `UNKNOWN`: check that `studioProVersion` (and
  `MENDIX_MX`, when set) is the version that last saved the app, since `mx` can't read another
  version's `.mpr`; if they match, use the fallback below. It covers every document, layouts, snippets, nanoflows and scheduled events
  included, needs no connection, and works while Studio Pro has the app open.

  **Only when it can't run** (`MX MISSING`, `MX FAILED`, `UNKNOWN` with the versions matching, `NOT SAVED`
  after a `save-app.ps1` "not confirmed" that isn't the greyed-out Save All, or `suite.mjs` answering
  `REFUSED` because the installed suite has no `mx-check.mjs` yet): name every document over the
  connection, which checks the live model, saved or not.
  For each module `list_modules` shows (except `System`),
  list its documents from disk (it holds what was saved; where the after-write note asks for a save, save first):
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/read-unit.mjs --list <Module>`.
  Each row becomes one `{documentType, documentName}` entry, with these changes:
  - the domain model (`DomainModels$DomainModel`, shown as `<Module>.(unnamed)`) is
    `{documentType: "DomainModels$DomainModel", documentName: "<Module>"}`;
  - a page is listed on disk as `Forms$Page`; send it as `Pages$Page`;
  - leave out what such a connection can't read (tried on 11.12.6): module security, module settings,
    nanoflows, scheduled events, snippets and layouts (`tested-limits.md`). Say in the report
    which types were left out.

  Send the entries in batches (20 per call is a safe size) and read every answer: an answer of
  `Could not find '<name>'` or an unknown-type error is a failure for that entry, not a pass.
  The check is clean only when every batch answers `No errors found.` On a large app this is slow
  and batches time out (Titan Time, 11.12.6: 7 batches of 20 at the 30-second limit); say so in the
  report and why `mx-check.mjs` couldn't run.

## Parking during the run

When a write is refused, an item depends on Sitting A that is not done yet, or the error checker
is stale, Claude parks it and moves on:

- Append a row to `work/handoff.md` under B6 (for Josh's actions) or note it in the step's row in
  `work/setup.md` (for Claude's own waits), with the exact action and how it will be checked.
- For an unchecked model document: `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/park.mjs
  <Module.Document> --reason "<why>"` so the stop hook does not hold the turn; the final pass re-checks it.
- Stop early only when every remaining step depends on parked items. Never stop to ask.
