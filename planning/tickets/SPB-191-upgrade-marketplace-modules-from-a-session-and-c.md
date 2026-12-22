---
id: SPB-191
title: Upgrade Marketplace modules from a session and clean up what breaks
type: story
status: done
priority: P3
epic: 
estimate: L
assignee: josh
labels: [upgrades, concord-ideas]
depends_on: []
requested_by: 
---

# SPB-191 — Upgrade Marketplace modules from a session and clean up what breaks

## Context

Josh asked for this on 2026-12-17 after comparing the suite with Concord (Mendix's Studio Pro add-on for coding agents). Mendix says Concord can "update a Marketplace module and clean up what breaks". The suite has no route for it: Claude can install a module through the connection (`install_marketplace_module`), and a restore point is taken first, but nothing lists which modules are behind, protects changes made inside a module, or works through the errors an update leaves.

Without it, module updates stay a by-hand job in Studio Pro, and changes a project made inside a Marketplace module can be lost without anyone noticing.

## Acceptance criteria

- [x] On request, Claude lists the app's Marketplace modules with the installed version, the newest version that works on the project's Studio Pro, and which are behind; this step changes nothing
- [x] Before an update, the plan names any changes the project made inside that module (`docs/marketplace-patches.md` where the project keeps one, and a comparison with the original module) and says how each will be carried over
- [x] Claude updates one module at a time, only after Josh approves the plan, with a restore point before each
- [x] After each update, the whole-app error check is compared with the one from before, the new errors are fixed, and anything left is listed for a person with the document and the reason
- [x] An update that can't be finished is put back, and the app matches its state from before
- [x] Proven on a proof copy with a module that breaks something and a module the project had changed, on each Studio Pro version the release claims
- [x] The authoring guide, `tested-limits.md`, the changelog and the plugin tests cover it, and it ships as a plugin release

## Notes

- **Check first:** whether `install_marketplace_module` updates a module that is already there, or only adds one. Its update behaviour isn't recorded in `tested-limits.md`. If it only adds, find another route or make that click Josh's step.
- Known: an install can time out and still land, so re-read before trying again (`tested-limits.md`, seen on Ameristar Orion X).
- Known: `mx show-module-version` reads a module's version. `mx module-import` and `mx update-widgets` write the model from the command line, which the safety floor doesn't allow; that decision is in the Studio Pro version ticket.
- The Marketplace may need a sign-in or a personal access token for version lists. Concord uses an optional Mendix token for this.
- Concord's claims are from Mendix's post of 2026-11-03 (https://www.mendix.com/blog/bring-your-own-agent-to-studio-pro-meet-concord/). We haven't tested them.
- **Gate 1 approved by Josh, 2026-12-22** (`planning/reviews/spb-191-192-193-gate-1.html`). Order: 193, 191, 192, each its own release.
- **Josh's decision, 2026-12-22:** `mx` (Mendix's own command-line tool) may write the model, and not only for updates and conversions: he doesn't want strict safety rules around it. The Studio Pro connection stays the normal route. Read as: keep only app closed and a restore point first; `mxcli` writes stay refused, since they give a model Studio Pro 11.12 won't open. `core.md`, `guard-exec.mjs` and `docs/starter-decisions.md` change to match.
- **Version lookup (Josh, 2026-12-22):** a read-only Marketplace personal access token he creates once, stored on the machine, never pasted in chat.
- Mendix docs: updates that keep changes need 11.12.3+ (11.12) or 11.16+, and the original and new .mpk; `mx module-import --import-mode update --original-mpk`. On 11.14 and 11.15 the command loses stored data, so refuse there. Untested by us: test first on a proof copy, and stop and tell Josh if it fails.
- **Read-only findings, 2026-12-22 (studio-box-2):**
  - `mx module-import` on 11.12.6 only adds a module: it has no `--import-mode`, so no update from the command line there. 11.17.0's has `update` with `--original-mpk`. The 11.12.3+ update that keeps changes is Studio Pro's own "Update from file" (App Explorer, right-click the module). This corrects the Gate 1 page, which said Titan Time could be updated by command line.
  - `install_marketplace_module` (11.12.6) does more than add: `conflictResolution` is `auto` (the default: replace if the module exists), `add` or `replace`. Replace isn't a merge, and its effect on changes and stored data is untested. It needs the version's UUID.
  - `mx show-module-version` answered 1.0.0 for all five Marketplace modules tried on the throwaway, so it isn't the Marketplace version. Find where the installed Marketplace version is kept.
  - The Content API (`https://marketplace-api.mendix.com/v1/content`) answers 401 without a token.
- **Token in place on studio-box-2, 2026-12-22.** Josh's file is `~/.mendix/marketplace-pat.txt`; an encrypted copy (Windows DPAPI) is `%LOCALAPPDATA%\mendix-agentic\marketplace.token`. Sent as `Authorization: MxToken <token>`. `GET /v1/content/<contentId>/versions` gives each version's `versionNumber`, `minSupportedMendixVersion`, `versionId` (the UUID `install_marketplace_module` needs) and a `downloadUrl` for its package. That settles the "newest version that works on this Studio Pro" question; the download itself is untried.
- **The "what's behind" list works in a read-only trial, 2026-12-22.** The installed version is on the module's own unit (`Projects$ModuleImpl`: `AppStoreVersion`, `AppStorePackageIdString` = the Content API's contentId, `AppStoreVersionGuid`). Matched to the API by contentId and `minSupportedMendixVersion`: throwaway 7 of 7 modules behind, Titan Time 13 of 14 (DocumentGeneration is current).
  - Edge cases seen: a module with no package id (AWSAuthentication, AmazonTextractConnector and UnitTesting on the 11.17 Ameristar proof) can't be matched and must be listed as "unknown". An installed version Mendix no longer lists (NanoflowCommons 6.0.0 and 5.1.6) may have no original package to download, which an update that keeps changes needs.
- **The command-line update doesn't work on 11.17.0 (tested 2026-12-22).** Proof copy `~/Mendix/spb-191-proof/main` on studio-box-2: a clone of the throwaway, `mx convert` to 11.17.0, 0 errors, with one page label and one style line changed inside Administration.
  - `mx module-import --import-mode update --original-mpk` failed on every real update: exit 308 (52 in Git Bash), "Module update failed for '<module>': Specified method is not supported."
  - Tried: Administration 4.3.2 to 4.5.0 on the changed copy, on an unchanged copy, and on brand-new 11.17.0 apps in both file formats (mpr v1 and v2); WebActions 2.11.0 to 2.11.2; packages as published and with their inner model converted to 11.17.0. The one run that passed was between two packages with the same content, so nothing was merged.
  - A failed update left the module at its old version; on the proof copy no file changed and the module's stored-data ids were the same.
  - DataWidgets is refused as a theme module ("Importing theme module is not supported"), by command line at least.
  - Package downloads with the token work (a 303 to files.appstore.mendix.com; send no token there).
  - Routes left: Studio Pro's own "Update from file" (11.12.3+ and 11.16+), and `install_marketplace_module` with `replace`, which doesn't merge. Neither is tried.
- **"Update from file" tested on both versions, 2026-12-22 (studio-box-2, proof copies in `~/Mendix/spb-191-proof`; evidence and scripts in `planning/reviews/spb-191-evidence/`).**
  - **11.12.6: the item isn't there.** Administration's right-click menu doesn't have it (`11.12.6-module-menu.png`), though the docs say 11.12.3+. Why isn't known. Mendix's release notes also say this feature loses stored data on 11.12.3 to 11.12.6, and that 11.12.7 fixes it and adds packages made before 11.12.0. So it needs 11.12.7 or newer; 11.12.7 itself is untested by us.
  - **11.17.0: it can be driven by a script** (App > Tools > Module Overview, select the module, Update > From file). Run on Administration 4.3.2 to 4.5.0 on two copies (the throwaway, and a copy of its first commit with untouched roles), each with one page label and one style line changed. Same result both times.
  - Kept: every entity's and attribute's stored-data id (`GUID` in the domain model; `$ID` changes and doesn't matter), our page label (that page resolved as Local), our style line.
  - Eight documents conflicted, seven of them never edited by us. Each is resolved by whole document, Local or New. Choosing Local for the changed page also means that page misses the publisher's changes.
  - **It leaves the app broken:** 23 errors (CE1613), because Studio Pro kept both the old and the new Administrator and User roles. The connection can't remove them: "an app store module and System are read-only". With the two old roles removed by a byte edit on a scratch copy, 10 widget errors (CE0463) showed behind them, and `mx update-widgets` cleared those: `mx check` 0 errors, stored-data ids unchanged, our label and style line kept. (`mx update-widgets` needs the .mpr's full path; a bare file name fails with "Value cannot be null (Parameter 'path')".) Still to prove: removing the two roles by a supported route, Studio Pro's own Security window; the byte edit was only a check.
  - "Cancel update" put everything back to the last commit both times (0 changed files). It discards anything uncommitted, so commit first.
  - The version label is wrong afterwards: Administration reads 2.0.1, because both published packages say 2.0.1 inside. The "what's behind" list can't trust the label after such an update.
  - `install_marketplace_module` with `replace` is still untested.
- **Josh approved building it for 11.17 and newer, 2026-12-22;** older versions only get the "what's behind" list, and Titan Time gets updates after SPB-192.
- **The whole route proven by hand-run scripts on 11.17.0, 2026-12-22 (`clean17` proof copy), ending at 0 errors and a local commit:**
  - Studio Pro refuses to start an update with anything uncommitted ("There are uncommitted changes").
  - The doubled roles come out in Studio Pro's own Security window (Changes > Security > Go to, delete the old one of each pair).
  - **Deleting them silently takes the module's role off the app's user roles.** Administrator lost `Administration.Administrator` and User lost `Administration.User`, with 0 errors reported. Put back over the connection (`insert` into the user role's `moduleRoles`). So access must be compared before and after every update; an error count doesn't show it.
  - The widget errors (CE0463) need the app closed and `mx update-widgets <full path>`. An open update survives closing and reopening Studio Pro (Commit and Cancel update are still there).
  - `vc_commit` can't conclude an update: Studio Pro shows "A module update is in progress... use the module update bar to commit" and the call times out. The bar's own Commit does it, and its arrow has "Commit locally". A Sign In box came up on the way; cancelling it still let the local commit through, with its `mx_metadata` note.
  - App > Tools > Update Widgets is something else: it fetches newer widget packages from the Marketplace.
  - Seen once: Studio Pro's WebView2 crashed after a reopen and the connection stopped answering; a restart fixed it.
- **The real command, run end to end on 11.17.0, 2026-12-22** (`marketplace.mjs`, proof copy `~/Mendix/spb-191-proof/main`):
  - `list`: 7 of 7 modules on 11.17.0 and on 11.12.6 (3 s). On 11.12.6 `plan` refuses and says why.
  - Administration 4.3.2 to 4.5.0, a module the project had changed (one page, one style file) and one that breaks things (23 then 10 errors): plan named exactly those changes; `update`, `widgets`, `check`, `finish` ended at 0 errors, access given back to both user roles, committed locally as 54886a8c, not pushed. Afterwards `list` says CURRENT 4.5.0.
  - Half-done updates put back with `cancel`: 0 changed files each time, same commit as before.
  - Found on DataWidgets 3.5.0 to 3.11.11: conflicts on **files** too (9 widget packages), whose menu says "Resolve conflict using New". A widget the project already updated past the module's keeps its newer version.
  - Found: Studio Pro rewrites the comments in action files on every run, so only imports and the marked code sections count as a project change.
  - Found: `finish` refused to commit while two files were still unresolved, so the check does its job.
  - Final code, same copy: DataWidgets 3.5.0 to 3.11.11 (10 conflicts, 30 widget errors, then 0; fc567e47), Administration again (8 conflicts; page and style kept; d2dae99e), WebActions 2.11.0 to 2.11.2 with a script file the project had changed kept (it stopped once with "reopen and run again", and went on from there to 0 errors).
  - Cause of the half-read lists: a Studio Pro 11.17.0 fault (stack trace read on screen): the Changes list refreshes after each answer and loses its accessibility data. Conflicted files all count as equal there. So files are answered in one go.
  - Forced failures: stopped half way four times, once by Studio Pro's own "Oops!"; `cancel` gave 0 changed files each time.
  - **Atlas_Core 4.1.3 to 4.8.0 can't be finished by Claude:** Studio Pro's update silently put back a widget the project had removed from three documents, and left the snippet LanguageSelectorWidget twice (3 errors, CE1613). `check` named all of it; ended with `cancel`.
- **Reviews (three fresh no-context reviewers, 2026-12-22):** 10 findings on the command, 8 on the `mx` guard, then 4 on the fixed code. Fixed all but one: `mx` writes don't enter the error-check record, so the docs say to run `mx check` after them.
- **Evidence for each criterion (2026-12-22, mendix-agentic 2.43.0, proof copies):**
  1. List: `marketplace.mjs list`, 7 of 7 modules on 11.12.6 and 11.17.0; reads only.
  2. Plan: names exactly the project's changes on Administration, WebActions and Atlas_Core and none on DataWidgets, and asks keep or take where both sides changed one. `docs/marketplace-patches.md` is pointed to where a project keeps one.
  3. One at a time: `update` refuses without a plan, an answer for each shared change, a clean tree and an unmoved commit. The restore point is that last commit, which `cancel` returns to.
  4. Errors: Administration 0 before, 10 after, 0 at the end; DataWidgets 30, then 0. What is left is listed with document and reason (Atlas_Core: 3 errors, 3 documents).
  5. Put back: `cancel` on Atlas_Core and on several stopped updates, 0 changed files, same commit.
  6. Claimed versions: updating on 11.17.0 only, proven there; the list on 11.12.6 and 11.17.0.
  7. Docs: SKILL.md, tested-limits, README, CHANGELOG; tests `marketplace-update.test.mjs` and `guard-exec.test.mjs`.
- **Released in 2.43.0** (50619f91, 2026-12-22): suite 1205 passed and 6 skipped, starter 19, tools 66, 0 failed.
- Close-out: nothing invalidated. SPB-254 gets this skill's version limit. The authoring guide covers it in `tested-limits.md` only; SPB-192 adds the pointer in its `SKILL.md`.
