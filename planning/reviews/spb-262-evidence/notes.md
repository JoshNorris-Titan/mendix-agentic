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
