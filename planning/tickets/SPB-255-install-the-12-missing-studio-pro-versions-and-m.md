---
id: SPB-255
title: Install the 12 missing Studio Pro versions and make a test app for each
type: task
status: done
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-255 — Install the 12 missing Studio Pro versions and make a test app for each

## Context

Nothing can be proven on a version that isn't installed. A Studio Pro can't open an app saved by a newer one, so the 11.12.6
throwaway is no use for 11.12.3 to 11.12.5: the base app has to be made in 11.12.2 and converted up.

## Acceptance criteria

- [x] 11.12.3, .4, .5, .7, .8, .9, 11.13.0, 11.14.0, 11.16.0, 11.16.1, 11.17.1 and 11.18.0 are installed on studio-box-2, and the four versions already there still open their apps.
- [x] A base test app saved in 11.12.2 holds what the proofs need: a module to write in, entities with access rules, a page, a layout, a queue, unit tests, a private constant, and two user roles.
- [x] One command makes the test app for a version: copy the base, convert it with that version's `mx convert`, give it its own local bare remote with `refs/notes/mx_metadata`, its own ports and an `apps.json` entry.
- [x] Each version opens its test app with no Java errors (CE6208, CE9803) and answers on its connection.

## Notes

- **Needs Josh:** the installers may ask for administrator approval, and the version-control sign-in box may need answering.
- `mx create-project` and `mx convert` both exist in 11.12.2 (checked 2026-12-22). Converting up is known to work for 11.12.6 to 11.17.0.
- Java 21 and 25 are both installed on studio-box-2. SPB-202 and SPB-216 were wrong Java paths in a version's own preferences, so check each new version's.
- Keep folder names short and with `-proof` or `throwaway` in them. 11.18 limits a versioned app's folder path to 177 characters.
- Installers are about 8 GB in all; delete them afterwards. Installed size wasn't measured, so check free space after the first two.
- One Studio Pro open at a time while proving, unless the proof is about two.
- **Installs done on studio-box-2, 2026-12-22 (Josh asked for these ahead of the rest of the ticket).** All 12 are in `C:\Program Files\Mendix`, about 1.5 GB each, and each one's `mx.exe` runs. None has been opened in Studio Pro yet, and the four older versions haven't been re-checked by opening their apps, so no box is ticked.
  - Silent install, from an admin session: `Mendix-<version>-Setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCLOSEAPPLICATIONS /SP- /LOG=<file>`, one at a time, 2 to 3 minutes each.
  - **11.14.0 hangs on a hidden box** when Java 25 is already installed: "Eclipse Adoptium 25 (x64) failed; code 1603", in spite of the silent switches. "Ignore" lets it finish (exit code 0). Mendix's notes list this as fixed in 11.15.
  - Java didn't change: 21.0.13.1 and 25.0.5.1 are still the only two. Each new version's own Java setting isn't checked yet.
  - 11.18.0's installer also added Mendix CLI 0.9.0-beta (`%LOCALAPPDATA%\mendix-cli\cli`, on the user's PATH). It hasn't been connected to Claude Code.
- **Started 2026-12-22.** Josh approved making the test apps once the suite release was out (3.0.1 is on `release`), so there is no separate Project Manager page. The base is `~/Mendix/throwaway-base` on studio-box-2, made with 11.12.2's `mx create-project` (Blank template).
- **All 16 test apps made and opened, 2026-12-22 (studio-box-2).** `planning/tools/make-version-app.mjs` makes them (`~/Mendix/throwaway-<version>`, MCP 7820 up, model 8820 up), `fill-version-base.mjs` holds the base's content, `smoke-version-app.mjs` opens, checks and closes them; results in `planning/reviews/spb-255-evidence/`. Each converted with its own `mx convert` and passed `mx check` with 0 errors, then opened, answered and closed.
  - **11.16.0 and 11.16.1 ask to convert an app their own `mx convert` just made** ("needs to be converted", same version named). Convert in-place adds one document and changes one; after committing that, both open with no box. A command that upgrades an app to 11.16 has to expect it (upgrade-studio-pro, SPB-259).
  - The connection can't check App Settings or App Security on 11.12 to 11.14, so a wrong Java path (CE6208, CE9803) isn't ruled out there from inside Studio Pro. Clean on 11.15 and up. All 16 settings rows name the installed Java 21.
  - Folders made by an elevated session belong to Administrators, and Studio Pro then stops with "repository path is not owned by current user"; the tool sets the owner.
  - **Not done:** the four older versions' own apps weren't re-opened, only their test apps.
- **Remade with unit tests, 2026-12-22.** Josh approved downloading Unit Testing (Marketplace 390, 10.0.8, needs 10.21) with this machine's Marketplace token. The base got it with `mx module-import`, `mx update-widgets` (26 CE0463) and `mx rename-design-properties` (CE6087), then `UT_SUB_Number_Double_Doubles`. All 16 apps were made again from it: 0 errors by `mx check`, and each opened, answered, checked clean and closed. The unit test hasn't been run yet; that needs the app running (SPB-256).
  - **11.12.2 wouldn't open the base while the import was uncommitted** ("Saving the original project file failed", in WriteBaseFile); committed, it opened. Seen twice; the cause isn't traced.
  - The first error check after opening can answer "checking is taking longer than usual", or not answer in 60 s on 11.12.2. The script waits and asks again (SPB-256 needs the same).
- **Java check and older apps, 2026-12-23 (studio-box-2).** `smoke-version-app.mjs --pane` with the new `read-errors-pane.ps1` reads Studio Pro's own Errors pane, which covers App Settings. Results and pictures in `planning/reviews/spb-255-evidence/`.
  - AC4: 11.12.2 to 11.12.9, 11.13.0 and 11.14.0 each opened, answered and showed 0 errors, so no CE6208 or CE9803. 11.15.0 and up were clean through the connection on 2026-12-22. Every version's saved Java 21 path is installed; 11.14.0 has no Java 25 path set (noted on SPB-260).
  - Control: with 11.12.3's Java path pointed at a folder that doesn't exist, the reader reported CE6208 (`control-wrong-java-11.12.3.json`); put back, 0 errors.
  - AC1: all 12 are in `C:\Program Files\Mendix` and opened. The older four opened apps they had: 11.12.2 a copy of WebCoQuote (0 errors; copy deleted), 11.12.6 `throwaway` (0), 11.15.0 `ameristar-1115-proof` (0), 11.17.0 `ameristar-1117` (1: CE7159, a private value with no value in that copy, seen since SPB-216; not Java).
  - 11.12.2 showed a "Crash Report" box on the WebCoQuote copy though nothing in its log says it crashed. Closed without sending; cause not traced. `close-app.ps1` refuses while it shows. Best Practice Recommender can also open itself over the Errors pane; the reader goes back.
  - Reviewed by a fresh subagent: 3 important, 6 minor, all fixed (chiefly: clean without the error rows read, a count read before a check ran, closing an app this run didn't open). The nine other versions and the 11.12.2, 11.12.6 and 11.15.0 apps were read before those fixes; each already showed its warnings, so a check had run.
  - The review's fixes were run live on 11.12.3 and `ameristar-1117`; the refusal to close an app this run didn't open was not tried.
  - Close-out 2026-12-23: no new tickets, none cancelled; SPB-256 to `ready`; notes added to SPB-256 and SPB-260.
