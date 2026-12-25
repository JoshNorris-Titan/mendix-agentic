# SPB-262: the new-release guide followed on 11.17.1, as if it had just come out

What a ticket's Notes would hold. Done 2026-12-25 on studio-box-2. The row for 11.17.1 was taken out of the table first.

## Step 0

- `new-releases.mjs`: 16 releases, `11.17.1 December 9, 2026 NO ROW installer is up`, exit 1.
- Release notes for 11.17.1: one fix (task queue threads slow in apps with many queues). To watch:
  - Known issue: `mx module-import replace` and `update` lose a module's stored ids. The suite doesn't use `mx module-import`.
  - Known issue: the Maia Chat pane may appear though Maia is off. It could stand where a screen step clicks.
  - Known issue: with your own model in Maia, switching back to Mendix's stops reasoning and caching until a new chat.
  - None stops a project upgrading.

## Step 1

- Installer downloaded (687,066,240 bytes): signature `Valid`, `CN=Mendix Technology B.V.`; deleted again.
- `mx.exe --help` prints its list of commands (its exit code is 1 for `--help`, on a good install too).
- **Not redone: the silent install.** 11.17.1 was installed already and had to stay, so the exit code, the install time and what it adds weren't seen again.
- The session has administrator rights. Java folders: `jdk-21.0.13.10002-hotspot`, `jdk-25.0.5.10002-hotspot`.

## Step 2

- The old test app was renamed to `throwaway-11.17.1-before-262`, its remote to `throwaway-11.17.1-remote.git-before-262`.
- `make-version-app.mjs 11.17.1`: `made, 0 errors`, exit 0, 1 min 35 s. `apps.json` unchanged (the entry was there).
- `make-version-app.test.mjs` and `apps.test.mjs`: 11 pass, 0 fail.
- Smoke test, first try: exit 1, `CHECK` though the connection said "No problems found" and the pane 0 Errors (`smoke-first-try.json`). The pane
  reader looked for *Check now* once, straight after clicking the Errors tab, and didn't find it; the picture shows it there. The reader
  now looks for up to 20 s (and since the review clicks the tab again every 5 s of it, which hasn't been run live), and the smoke test's line says so when it isn't found.
- Second try: `11.17.1: opened in 54 s, 10 tools, clean, pane 0 Errors, 2 Deprecations, 26 Warnings; closed true`, exit 0. No "needs to be converted" box.

## Step 3

- Tools: the same ten as 11.17.0 and 11.18.0. Every tool's arguments and text are 11.17.0's, except that
  `glob`'s text lists the same folders in another order (`/edc-schemas` comes earlier).
- Against 11.18.0: the arguments of `pg_patch_page` and `pg_read_page` and the texts of `glob`, `list_modules` and those two differ. No tool new or renamed.
- Handlers: 28, as on 11.17.0 and 11.18.0, every one sorted already in `lib/handlers.mjs` (`reads/jobs` in both whole runs, in full in `11.17.1.json`).
  `11.17.1.handlers.txt` has 27: asked by hand just after Studio Pro opened, it lacks `mcp_mendix-marketplace_Component_GetComponentIDsByCriteria`,
  likely because that one comes a little later. That wasn't looked into.
- `mx check`, `convert`, `module-import`: only the version number differs from 11.17.0. Against 11.18.0, 11.17.1 still has `check --performance`,
  `module-import --import-mode replace` and `--metadata`, lacks `check --best-practice-codes`, and `module-import`'s exit codes from 10 up are one higher.

## Step 4

- `prove-version.mjs 11.17.1` on c88c800f, no row in the table: 74 pass, 0 fail, 4 not possible, 0 not run, exit 0, 28 minutes.
- Not possible: a role taken off an access rule, a nanoflow and a rule made over the connection (written in `tested-limits.md`), and
  `sharing/route`, which needs the row.
- `sharing/direct` passed with the suite's own commit in its answer; 4 Sign In boxes declined.
- `prove-hands-off.mjs 11.17.1 --out-of-date` on 58499c29: `PASS`, exit 0, 10.5 minutes, 50 of 50 rewritten files left out of the commit, $2.72 at list price.

## Step 5

Nothing failed. The one fix is the test tool's, in step 2.

## Step 6

- Tests with no row: 14 of the suite's fail and 1 of `planning/tools`; with the row in: 1,823 tests, 0 fail, 7 skipped, and 174 of 174. They hold
  11.17.1's old answers already, so no list had to be updated. 13 of the 14 are in files the guide names, or list 11.17.1 as an example
  (`upgrade-studio-pro.test.mjs`); `nodeProcesses` in `screen-demo-present.test.mjs` was a slow machine, and passed the second time.
- What people read named 11.17.1 already and is true of the new run. Added: `Microflows$Rule` isn't a document type there either.
- Last whole run, on 5ca88893 with the row in: 75 pass, 0 fail, 3 not possible, 0 not run, no warning, nothing differs, exit 0. `sharing/route` passes now.
- `new-releases.mjs`: `11.17.1 ... in the table`, exit 0.
- The old row against the new one: every fact the same; only the evidence text differs.

## Step 7

Not done, on purpose: no push, tag, version number or changelog.

## What this trial didn't exercise

- **The silent install** (step 1): 11.17.1 was installed already. Only the download, the signature and `mx --help` were tried.
- **The release** (step 7), and filing and closing a ticket (steps 0 and 7).
- **Edits 11.17.1 already had**, so nobody has shown that the guide leads to them: `VERSIONS` in `make-version-app.mjs`, the `apps.json` entry, its
  `WARNINGS` line, the versions the tests list, and most of the docs in step 6.3. Which tests fail without the row was seen; updating their lists wasn't.
- **What only a failure needs:** step 5 (a fix, a limit with an `EXPLAINED` entry), `--resume`, `--parts` and `--restore`, the hands-off run without
  `--out-of-date`, and the "needs to be converted" box. The guide's words on these are from the code, not from a run.
