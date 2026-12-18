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

Java actions are refused by the connection (create and update). Once A4–A6 exist and the app
has been built once, Claude writes the user code between `BEGIN USER CODE` / `END USER CODE`
from the templates.

## Sitting B: one handoff at the end

When you say Sitting B is done, save in Studio Pro first: the final pass may need to close and reopen
it (only after you confirm it is saved, and never by force).

| # | In Studio Pro | Exact shape | Claude checks it by |
|---|---|---|---|
| B1 | Paste the two private values | App Settings → Configurations → Default → Constants: `UnitTesting.RemoteApiPassword` from `.claude/state/unittest-password`; `Core.CONST_TestAccountPassword` from `.claude/state/test-account-password` (Claude opens both files in VS Code) | the unit-test run authenticates; the seed flow signs in |
| B3 | Update security, only if the error check flags "entity access out of date" | Domain model of each listed module → *Update security* | whole-app `ped_check_errors` (by version, below) |
| B4 | Update all widgets, only if flagged | App → *Update all widgets* | whole-app `ped_check_errors` (by version, below) |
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
closed Studio Pro by itself (proven on 11.12.6, SPB-097); Save is expected to but wasn't tried; Cancel
leaves it open. If no prompt is showing, Josh finishes what's open in Studio Pro and closes it himself.
Then Claude runs `revive.mjs --model-service --no-force` again, which opens it with the model service; if
Studio Pro is still open, that run says so again and Claude hands it back to Josh.
Then: whole-app `ped_check_errors` (below), app
run (`app-run.mjs --restart`), unit tests (`run-unit-tests.mjs`), and a browser sign-in as the admin
and as one test account. The result goes in `work/setup.md`, and `setup-approval.mjs end` closes setup's approval (and removes the mark step 1's `begin` made).

## The whole-app error check

Every "whole-app `ped_check_errors`" or "`ped_check_errors` with no filter" in the starter means
this. The argument depends on the version; read `ped_check_errors`'s own input schema:

- **It takes `filters` (11.15 and later):** call it with no filter (`{}`).
- **It takes `documents` (11.12.x):** there is no whole-app form. `{}` and `filters` are input
  errors, and `documents: []` answers `No errors found.` having checked nothing, so it never
  counts. Name every document instead. For each module `list_modules` shows (except `System`),
  list its documents from disk (on 11.12.6 disk matches the model after every write):
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/read-unit.mjs --list <Module>`.
  Each row becomes one `{documentType, documentName}` entry, with these changes:
  - the domain model (`DomainModels$DomainModel`, shown as `<Module>.(unnamed)`) is
    `{documentType: "DomainModels$DomainModel", documentName: "<Module>"}`;
  - a page is listed on disk as `Forms$Page`; send it as `Pages$Page`;
  - leave out what the 11.12.6 connection can't read: module security, module settings,
    nanoflows, scheduled events, snippets and layouts (`tested-limits.md`). Say in the report
    which types were left out. (Scheduled events are still checked: `mx check` on the `.mpr` reports
    an event whose microflow is missing (`CE1613`) or that has no schedule (`CE0190`), and `jobs.mjs`
    reads each one back as it writes it; `jobs.mjs show event <Module.Event>` reads it again.)

  Send the entries in batches (20 per call is a safe size) and read every answer: an answer of
  `Could not find '<name>'` or an unknown-type error is a failure for that entry, not a pass.
  The check is clean only when every batch answers `No errors found.`

## Parking during the run

When a write is refused, an item depends on Sitting A that is not done yet, or the error checker
is stale, Claude parks it and moves on:

- Append a row to `work/handoff.md` under B6 (for Josh's actions) or note it in the step's row in
  `work/setup.md` (for Claude's own waits), with the exact action and how it will be checked.
- For an unchecked model document: `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/park.mjs
  <Module.Document> --reason "<why>"` so the stop hook does not hold the turn; the final pass re-checks it.
- Stop early only when every remaining step depends on parked items. Never stop to ask.
