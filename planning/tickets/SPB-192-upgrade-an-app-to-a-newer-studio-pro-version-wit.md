---
id: SPB-192
title: Upgrade an app to a newer Studio Pro version with a list of what still needs a person
type: story
status: done
priority: P3
epic: 
estimate: L
assignee: josh
labels: [upgrades, concord-ideas]
depends_on: [SPB-191]
requested_by: 
---

# SPB-192 — Upgrade an app to a newer Studio Pro version with a list of what still needs a person

## Context

Josh asked for this on 2026-12-17 after comparing the suite with Concord (Mendix's Studio Pro add-on for coding agents). Mendix says Concord can carry an app to a newer version, even Mendix 9 to 11: it reads the errors, updates widgets and modules, fixes what it can, and hands over a list of what still needs a person. The suite has nothing for this. `upgrade-suite` only moves a project to a newer release of the suite.

Split from SPB-191 (Marketplace modules) because each can ship alone. It depends on that ticket because a version upgrade usually needs newer modules too.

## Acceptance criteria

- [x] Josh has decided how the conversion runs, and the decision is in `docs/starter-decisions.md`: either he opens the app in the new Studio Pro and lets it convert, or the safety floor gains a named exception for `mx convert` and `mx update-widgets`
- [x] Before anything changes, Claude gives a readiness report: the current and target versions, modules and widgets that need updating, deprecations, the Java version, and whether the suite is proven on the target version
- [x] The upgrade runs on its own branch or a copy, never straight on the project's main line
- [x] After conversion, Claude updates widgets and modules, fixes the errors it can, and the app builds and starts locally
- [x] It ends with one page: what was fixed, what still needs a person and where, and which screens to look at
- [x] The project's settings match the new version (`studioProVersion`, port) and `workspace-doctor.mjs` passes
- [x] Proven on a proof copy moving from 11.12.6 to 11.17.0, including a forced failure that leaves the original untouched
- [x] The docs, changelog and plugin tests cover it, and it ships as a plugin release

## Notes

- **The decision comes first.** `core.md` says the command line never writes the model and no setting loosens that. `mx convert` and `mx update-widgets` both write it.
- Known: the throwaway was moved to 11.17.0 with `mx convert --in-place` (`throwaway-1117`, `tested-limits.md`), so the command works on a small app.
- `mx export-update-assistant` lists the Update Assistant's deprecations, which may feed the readiness report. Not tried.
- Older starting points (Mendix 9 or 10) are out of scope here. File a separate ticket if a project needs one.
- Concord's claims are from Mendix's post of 2026-11-03 (https://www.mendix.com/blog/bring-your-own-agent-to-studio-pro-meet-concord/). We haven't tested them.
- **Gate 1 approved by Josh, 2026-12-22** (`planning/reviews/spb-191-192-193-gate-1.html`). Order: 193, 191, 192, each its own release.
- **Josh's decision, 2026-12-22:** `mx` (Mendix's own command-line tool) may write the model, and not only for updates and conversions: he doesn't want strict safety rules around it. The Studio Pro connection stays the normal route. Read as: keep only app closed and a restore point first; `mxcli` writes stay refused, since they give a model Studio Pro 11.12 won't open. `core.md`, `guard-exec.mjs` and `docs/starter-decisions.md` change to match.
- From SPB-191 (2026-12-22): this release also adds a pointer to `marketplace-update` in the authoring guide (`studio-pro-authoring/SKILL.md`). `mx convert` may be used (app closed, restore point first).
- **First trial, 2026-12-22 (studio-box-2, `~/Mendix/spb-192-proof`: `main` untouched on 11.12.6, `probe` converted; both copies of the throwaway, bare remote beside them).** `mx convert --in-place` with 11.17.0's mx: 17 s, 0 errors before and after, Java stays 21, 76 model files changed. The throwaway is simple, so a clean result there says little about a real app: Ameristar's 11.15 to 11.17 gave 14 new CE1571 errors.
- **Titan Time tried on a clone, 2026-12-22** (`~/Mendix/spb-192-proof/tt-probe`, own local bare remote; the real checkout only read). 11.12.6 to 11.17.0: 67 s, 0 errors before, **37 after, all CE0456 "Condition for visibility needs to be updated"**; 5 new deprecations (4 CW0785, 1 CW2512); 148 warnings before and after. Next: whether those 37 can be fixed over the connection.
- `mx check -w -d` before and after is a better source for the readiness report than `mx export-update-assistant`, which said "no deprecations" on both versions of the throwaway where the check shows 1 and 2. Run `mx` with a time limit and its output to a file: in a pipe the export once never closed.
- **The 37 errors come from one Marketplace module** (WorkflowCommons 4.3.0, which doesn't know 11.17's new workflow step types). Updating it to 4.12.0 on the copy mended all 37: 0 errors, committed locally (0005b1ff), built, started, sign-in page answered on 8081 (2026-12-22).
- **That update found faults in 2.43.0's `marketplace-update`,** fixed in 2.44.0: deleting a doubled role could strip it from about 180 documents (the check caught it); documents with one shared name stopped it; false alarms on visibility lists, setup settings and entities that are never stored.
- **Forced failures (2026-12-22, copy of the throwaway):** the wrong mx, and mx killed while saving, twice. Each time: same commit, no changes, no leftover branch, same settings. The first kill showed a hidden leftover (`mprcontents/mprjournal_*`, git-ignored) that broke the next conversion; now removed, and a retry straight after works. (That was the first design, converting in place; see below.)
- **A branch only this machine has can't be opened by Studio Pro 11.17.0** ("Unable to find 'system' property in 'system'"). So `convert` puts the branch's name on the server at the old commit. This is probably also what SPB-023 saw on a copy with no remote.
- **Rebuilt after review (2026-12-22):** the conversion now runs in a git worktree in the temp folder, and the app is switched to the commit only once it worked. Four reviews by fresh subagents found 14, 17, 11 and 7 points; all handled, most with a test. The fixes to the last seven weren't reviewed again, only tested.
- **Evidence per criterion (studio-box-2, 2026-12-22):**
  1. Decision: `docs/starter-decisions.md`, *Mendix's own `mx` may write the model* and the line after it.
  2. Report: `upgrade.mjs ready --to 11.17.0` on the Titan Time copy, 150 s: versions, 37 new errors with the module and version that mends them, 5 deprecations, Java 21 to 21, 13 of 14 modules behind; a `KNOW` line when the suite isn't proven on the target.
  3. Own branch: `upgrade/studio-pro-11.17.0`; `main` at the same commit before and after.
  4. Widgets, modules, errors: WorkflowCommons 4.3.0 to 4.12.0 on `tt-probe` took 37 to 0; built, started, sign-in page answered. Not signed in, no screens clicked through.
  5. Page: `spb-192-proof-page.html` in the served artifacts folder.
  6. `studioProVersion` moved to 11.17.0 and back; `workspace-doctor.mjs` exit 0 with the app open (2 warnings: the branch isn't `main`, and the proof workspace has no git ask rules).
  7. 11.12.6 to 11.17.0 end to end on a fresh Titan Time copy: ready, convert, open, opened, doctor, page, `back` refused while open, `back`: same commit, same settings, 0 changes. Forced failures with the real converter on the throwaway copy, killed with about 400 files written and a journal open: mx killed, then the command itself killed; both times the app had the same commit, 0 changes, same settings, no journal, no branch; a conversion straight after worked.
- **Administration 4.3.2 to 4.5.0 again on the new role handling** (2026-12-22): each doubled role was still used by both copies (the module's own uses with one, the app's user roles with the other). Now merged; check CLEAN, 824e2f6a on the proof copy.
  8. Shipped as mendix-agentic 2.44.0: dc55037b on `main`, `release` and the tag. Tests: suite 1,254 passed, 6 skipped; starter 19; tools 66; none failed.
- Close-out: no new tickets, none cancelled or moved. SPB-248 can start now.
