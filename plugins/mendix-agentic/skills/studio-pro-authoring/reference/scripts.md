# Helper scripts for unattended runs

Read this when a step says to run one of these, or when you need to check something without
asking Josh. All live in `scripts/` next to this skill's `SKILL.md` and run with plain Node (22 or
later, no installs). They find the workspace from `CLAUDE_PROJECT_DIR` or the current folder, and
take the port from `mcpPort` in `.claude/mendix-project.json` unless `--mcp-port` is given.
Only `app-run.mjs` changes anything, and only the running app, never the model.

## read-unit.mjs: read a document from disk

For what the connection cannot read on 11.15: layouts, nanoflows, Java and JavaScript actions,
scheduled events. It decodes `mprcontents/**/*.mxunit` (BSON) and takes module and folder names
from the `.mpr`. On 11.15 disk matches the model after every write.

```text
node read-unit.mjs --layout <Theme>.Layout_Main --expect <starter>/skills/scaffold-theme/reference/layout-specs/Layout_Main.json
node read-unit.mjs --nanoflow Core.NACT_FocusMain
node read-unit.mjs --summary Core.JA_GetObjectKey        (also JS actions, scheduled events, microflows)
node read-unit.mjs Core.ChangeLog_Prune                   (the whole unit as JSON)
node read-unit.mjs --list OrionX_Theme
```

- `--layout` prints the widget tree, one widget per line: type, name, render mode, class,
  caption, action and target. With `--expect` every difference is listed at once (`MISSING`,
  `MOVED`, `EXTRA`, `DIFFERENT`, `ORDER`), then `RESULT matches` (exit 0) or
  `RESULT n difference(s)` (exit 1). The four specs are the starter's (`<starter>` is the mendix-starter plugin's folder), in `scaffold-theme/reference/layout-specs/`; a project not made by the starter writes its own.
- `--nanoflow` and `--summary` on a flow: allowed roles, entity access, return type and each
  action with its target (`JavaScriptActionCallAction -> OrionX_Theme.JS_FocusMain`).
- Java and JavaScript actions: parameters, return type, and `user code implemented (n lines)` or
  `STUB` when the body is still the generated placeholder.
- Scheduled events: microflow, enabled, schedule (`DaySchedule HourOfDay=4 MinuteOfHour=0`),
  start time, time zone. `enabled false` is normal locally; the Portal switches events on.
- `NOT FOUND` (exit 2): the document has not reached disk, or the name is wrong.

## app-run.mjs: run the app and get its URL

Claude runs the app; Josh never presses F5. Needs `allowRunApp: true`.

```text
node app-run.mjs --status
node app-run.mjs --restart --wait login
node app-run.mjs --wait unittests
```

- Without `--restart` a running app is used as it is; run `--restart` after model changes.
- It checks the `mendix_app` handler's actions first, confirms a fresh build under
  `deployment/`, and sends `run` a second time when nothing happens within 60 s (Studio Pro
  ignored a run twice on Ameristar).
- The URL comes from the status's `appUrl`, else the Default configuration's runtime port, else
  8080. The port moves when 8080 is taken (8081 on Ameristar).
- The last line is `URL=<url>`, also written to `.claude/state/app-url` for
  `run-unit-tests.mjs`. Exit 0 up, 1 did not come up (the line before says why), 2 refused.

## check-all.mjs: error-check several documents and catch a stale checker

```text
node check-all.mjs --docs Core.ACT_Account_Create,Core.DS_Account_Rows,Main
```

- One `ped_check_errors` per document. One line each: `CLEAN`, `ERRORS n` (first errors under
  it), `STALE` or `UNKNOWN`; then a JSON summary on the last line.
- `STALE`: the error listing repeated the previous `Check ID` (kept in
  `.claude/state/last-check-id`), so Studio Pro's checker had not re-run and the answer cannot be
  trusted. It re-checks once after 5 s (`--retries`, `--wait`). Still stale: park the document
  with `park.mjs` and carry on; the final pass re-checks it.
- A name is a prefix (`Core.ACT_Save` also covers `Core.ACT_Save_All`), and a name that does not
  exist also answers "No errors found.", so spell names exactly.
- Exit 0 all clean, 1 errors, 3 stale or unknown.

## mf-build.mjs: microflow payloads from a spec

Builds the two-step payloads every Ameristar flow was built with (`microflows.md`).

```text
node mf-build.mjs --spec work/flows/UT_X.json --out work/flows/UT_X
node mf-build.mjs --spec work/flows/UT_X.json --compare
```

- `--out` writes `outline.json` (the `ped_create_document` arguments) and `ops.json` (a list of
  `ped_update_document` arguments: send them in order, one call each). Call 1 holds every action,
  split condition, return value and the documentation. Ranges, sort items, log template
  arguments and allowed roles follow in later calls, never two adds to one list in one call.
- It prints the object indexes the ops assume. Read the flow after the create and confirm them
  before sending the ops.
- `--compare` reads the existing flow (read-only) and lists every place it differs from the
  spec; `RESULT ... matches the spec` means the spec would build that flow. Flow wiring is
  counted, not compared.
- Proven by `--compare` against Ameristar's flows: the unit tests, `DS_Account_Rows` (parameter,
  range, sort, roles) and `SUB_ChangeLog_PruneBatch` (log arguments, split, queued call). Sending
  a split, merge or queued call from this outline is unverified on 11.15.

A spec, for the shape (step kinds are listed in the script's header):

```json
{ "name": "UT_SUB_Migration_HasRun_FalseForUnknownName", "module": "Core",
  "folder": "995. Unit Tests/Migrations", "documentation": "...",
  "steps": [
    { "kind": "report", "message": "Call SUB_Migration_HasRun with ut-migration-unknown" },
    { "kind": "call", "microflow": "Core.SUB_Migration_HasRun",
      "args": { "MigrationName": "'ut-migration-unknown'" }, "out": "HasRun" },
    { "kind": "report", "message": "Verify it returns false" },
    { "kind": "assert", "name": "Unknown migration has not run", "expression": "not($HasRun)",
      "failure": "'SUB_Migration_HasRun returned true for a name never marked applied'" } ] }
```

## ds-smoke.mjs: data-source flows that would fail on security

```text
node ds-smoke.mjs
node ds-smoke.mjs --prefix ACT_
```

- Lists the `DS_` flows in the app's own modules. `OK ... entity access off` is the starter's
  default (`grid-tables.md`). With entity access on, every change, create, commit and delete is
  checked against the entity's access rules for each allowed role; `FLAG` lists each right a
  role lacks. A role from another module is followed through the user roles that hold it.
- `NO ROLES`: a `DS_`, `ACT_` or `NAV_` flow with no allowed roles. `UNKNOWN`: an object whose
  entity it could not tell; check by hand.
- Exit 0 nothing flagged, 1 something flagged.

## Also here

- `park.mjs`: park a document the error check cannot clear now (stale checker, waits on Josh).
- `mcp-call.mjs <port> tools | <tool> '<json>'`: one raw connection call, for diagnosis.
- `probe-readonly.mjs`, `probe-writes.mjs`: the connection re-test (`tested-limits.md`).
- `studio-pro-authoring/scripts/run-unit-tests.mjs`: takes its URL from `--url`, then
  `.claude/state/app-url`, then `localAppUrl`, then 8080.
  `--expect-red <tests>` runs against a flow broken on purpose: each named test prints
  `SHOWN RED`, or `NOT RED` when it still passed (the test can't fail). Other failures that run
  are listed as `ALSO FAILED` and don't change the exit code.
- `anon-access.mjs [--base <ref>]`: after a security change, every grant to the anonymous module
  roles (the guest user role's) that existed at `--base` (default the last commit) is still in
  the changed documents: access rules, page and flow roles, the guest user role itself. `LOST`
  lines exit 1; `ADDED` lines are new anonymous access to review. Reads the files on disk, so on
  11.12.2 it sees the last save. Titan Time, 30 commits and 152 changed documents: 3 s.
