---
id: SPB-288
title: Move Purchasing onto the suite
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-288 â€” Move Purchasing onto the suite

## Context

Josh asked (2026-11-15) to put the suite on Purchasing, C:\Users\Josh\Mendix\Purchasing-main (Studio Pro 11.12.2, MCP port 7783, branch main, clean, up to date with origin), in a workspace folder C:\Users\Josh\Mendix\Purchasing. Like DataConnect before SPB-238, it runs its own gitignored local tooling: a 192-line CLAUDE.md, AGENTS.md, .claude hooks (guard-exec, pre-write-checkpoint, post-write-remind), 11 mxcli commands, 29 lint rules, .ai-context, mxcli, plans. Purchasing embeds the DataConnect shared module. Follows the SPB-238 recipe.

## Acceptance criteria

- [x] The move is done on a proof copy first (`C:\Users\Josh\Mendix\spb-288-proof\purchasing`), with `workspace-doctor.mjs` run there, and Josh approves a proof page before the real folder changes
- [x] Purchasing has a workspace folder `C:\Users\Josh\Mendix\Purchasing` with the checkout moved inside it as `main`; the checkout's git state (branch, HEAD `7a9befd5`, clean tree) is unchanged by the move
- [x] The workspace declares the suite from GitHub at `ref: "release"` with `autoUpdate: false`, enables only `mendix-agentic@mendix-agentic`, has it installed at project scope, and records the version with `upgrade-suite`
- [x] `mendix-project.json` carries `checkout: "main"`, `studioProVersion: "11.12.2"`, the MCP port chosen at Gate 1, `identity.modules`, the lint and test settings chosen at Gate 1; `settings.mjs problems` is empty
- [x] Purchasing's own rules (from its current CLAUDE.md and AGENTS.md) are in the workspace `CLAUDE.md`; what duplicates the suite core is cut, shown on the proof first
- [x] Its own hooks and slash commands are retired (the suite covers them); of `.ai-context` only what Gate 1 keeps stays
- [x] No file in the workspace is a private copy of a suite file (listed and checked against the suite)
- [x] `workspace-doctor.mjs` passes in the real workspace, a session started there loads the suite and reads Purchasing's rules, and the external backup `C:\Users\Josh\purchasing-agentic-config` matches the new layout

## Notes

2026-11-15: found while reading: `.mcp.json` points at 7783 (no other project uses it; Titan Time 7782, Demo App 7785, WebCoQuote 7787, DataConnect 7788); 56 entries in `.ai-context/skills`; `C:\Users\Josh\purchasing-agentic-config` exists; `Purchasing-ATTACHMENTS-REFERENCE` sits beside the checkout and is not part of this move. Studio Pro is not running.

2026-11-15: Gate 1 at `reviews/spb-288-gate-1.html`, waiting on approval.

**Gate 1 approved (Josh, 2026-11-15), all recommendations:** (1) workspace `Mendix\Purchasing` with the checkout moved in as `main`; (2) lint on, register started from today's findings; (3) a rule that DataConnect, DataConnect_UI and SAPODataConnector are not changed from Purchasing, and they are in `lint.exclude`; (4) keep only the integration notes in `.ai-context/skills`, retire the rest.

**Proof (2026-11-15)** on `C:\Users\Josh\Mendix\spb-288-proof\purchasing` (robocopy of `Purchasing-main` into `main\`, dates kept; git state unchanged: `main` at `7a9befd5`, clean). Workspace laid out like DataConnect's: `CLAUDE.md` (192 â†’ 131 lines, `claude-md-cut.diff`), `.mcp.json` on 7783, `.claude/settings.json` declaring the suite (`release`, `autoUpdate: false`), `.claude/mendix-project.json` (identity modules PurchaseApprovals, Administrative, AuthZ; `tests.unit: false`, `tests.newEndToEnd: false`; `standardMendixMode: true` (140 Data grid 2 units); `checkoutWrites` lint-rules; `lint.exclude` System, DataConnect, DataConnect_UI, SAPODataConnector), `docs/lint-register.md`, `plans/` (17 plans, README marked as archive plus the approved-plan record), `mdlsource/` (archive), 9 integration notes plus a README in `.ai-context/skills`, `.playwright/cli.config.json`; in `main\` only gitignored `.claude/lint-rules` (the suite's set exactly), `.claude/settings.json` (git deny) and a pointer `CLAUDE.md`; `mock-odata/` and the Linux `mxcli` stay in `main\` (gitignored, as before). Retired: 3 hooks, 11 commands, `vscode-mdl.vsix`, `settings.local.json` in main, `AGENTS.md`, 47 notes. Found: Purchasing's `DataConnect` module is DataConnect's consumed OData service (19 entities), not the full module; the old CLAUDE.md named port 7782 while `.mcp.json` used 7783. Evidence in `reviews/spb-288-evidence/`: `proof-upgrade-check.txt` (2.2.0/2.2.0/2.2.0, 12 git ask rules), `proof-settings-problems.txt` ([]), `proof-doctor.txt` (all clear after stripping a BOM PowerShell 5.1 wrote into `.mcp.json`), `proof-session-start.txt` (27 skills, `# Purchasing: project rules`, unit and E2E steps left out), `proof-guards.txt` (mxcli exec/docker and shell write into main denied; status, lint, lint-rules copy allowed; `git commit/push` not hook-blocked, by the suite's design since SPB-240/SPB-283), `proof-lint.txt` + `proof-lint-register.txt` (1,934 of 1,934 accepted, 762 rows, full mode), `proof-private-copies.txt` (only the 29 lint rules equal suite files). Waiting on `reviews/spb-288-proof-review.html`.

**Proof review approved (Josh, 2026-11-15):** (1) the CLAUDE.md as drafted, keeping the saved-plan record; (2) the security findings stay accepted as open, no ticket; (3) `standardMendixMode: true`; (4) `mdlsource\` retired (its 8 scripts are in `purchasing-agentic-config` history, `payload/mdlsource`, commit `13ce9e3`), not the recommendation. Proof updated to match: `mdlsource\` removed and dropped from the CLAUDE.md layout.

**Real move (2026-11-15).** Backups of every agentic file and the checkout's git state in `reviews/spb-288-evidence/real-before/` (179 files: `.claude`, `.ai-context`, `.playwright`, `plans`, `mdlsource`, `CLAUDE.md`, `AGENTS.md`, `.mcp.json`, `git-head.txt`, `git-status.txt`, `git-stash.txt`). `Purchasing-main` moved (Studio Pro had it closed) to `C:\Users\Josh\Mendix\Purchasing\main`; HEAD still `7a9befd5`, `git status` clean. Workspace laid out from the approved proof: a file-by-file hash comparison against the proof (outside `main\` except `main\CLAUDE.md` and `main\.claude\`, and outside `.claude\state`) shows no difference. `claude plugin install --scope project`; `upgrade.mjs --check` 2.2.0/2.2.0/2.2.0. Evidence: `real-upgrade-check.txt`, `real-settings-problems.txt` ([]), `real-doctor.txt` (all clear, standard Mendix mode shown), `real-lint.txt` + `real-lint-register.txt` (1,934 of 1,934 accepted, full mode), `real-guards.txt` (mxcli exec/docker and shell write into main denied; status, lint, lint-rules copy allowed), `real-session-start.txt` (27 skills, `# Purchasing: project rules`, unit and E2E steps left out; its launch of Studio Pro was refused because the workspace isn't trusted yet), `real-private-copies.txt` (only the 29 lint rules equal suite files). External backup `C:\Users\Josh\purchasing-agentic-config`: `backup.ps1`/`restore.ps1` point at the workspace layout (they also carried Josh's uncommitted `.mcp.json` addition, now covered), stale `payload/mdlsource`, `AGENTS.md`, `.gitattributes` and retired notes removed (in history), re-run, committed `80308f6` (local repo, no remote). Left for Josh: accept the workspace trust dialog once at `C:\Users\Josh\Mendix\Purchasing`; the proof copy `C:\Users\Josh\Mendix\spb-288-proof` is kept like the other proofs.
2026-11-15: Josh accepted the workspace trust dialog at `C:\Users\Josh\Mendix\Purchasing` (`hasTrustDialogAccepted: true` in `~/.claude.json`).

**Fresh-context review (2026-11-15)**, 12 findings. Fixed: (1) the suite's `work\` folder was in neither the backup nor the CLAUDE.md layout: added to both, plus `work\plans\<TICKET>.md` named as where the plan is written; (2) CLAUDE.md named workflow `PurchaseRequestItem`, the model has `PurchaseRequestItem_V2` (checked with `SHOW WORKFLOWS`); (3) CLAUDE.md roles said Requester and left out ApprovalManager, Impersonator, Anonymous: now all 8 as `SHOW USER ROLES` lists them; (4) the `CONV008 | ProjectSecurity` and `MPR003 | PurchaseApprovals.DomainModel` rows also accept any new finding of that rule (the register matches rule + element, and both rules report at one element): reasons now say so instead of "the rule stays on"; (5) `plans\README.md` said the plan goes in chat: now names `work\plans\`; (8) evidence `new-CLAUDE.md` and `claude-md-cut.diff` regenerated from the live file; (10) `main\mock-odata\` (never backed up) added to the backup, `node_modules` excluded. Backup re-run, committed `390d561`. Already resolved: (7) Josh accepted the trust dialog after the review started. By design, left: (6) no hook or deny on `git commit`/`push` from the workspace (SPB-240, SPB-283); the CLAUDE.md rule and `main\.claude\settings.json` stand. Left as is: (9) `settings.local.json` is skipped by Josh's global gitignore in the backup repo, its only content is also in settings.json; (11) `main\Purchasing_main.launch` and `main\deployment\` still name the old path, gitignored build output Studio Pro regenerates; (12) the old `opusplan` model setting and a few read-only allow rules dropped, as for DataConnect; `reservedPorts` lists only the 11.12.2 projects' ports. After the fixes: doctor all clear, register complete (1,934 of 1,934), `main` at `7a9befd5`, clean.

Evidence page `reviews/spb-288-evidence.html`, waiting on Josh.

**Evidence approved (Josh, 2026-11-15):** close approved; file a ticket for DataConnect's backup missing `work\`, and a suite ticket for whole-app lint findings. Page: `reviews/spb-288-evidence.html`.

**Close-out review (2026-11-15).** Discovered: SPB-289 (DataConnect's backup leaves out `work\`, ready) and SPB-290 (lint register: a whole-app finding accepted once hides every new one, suite bug, backlog), both asked for on the evidence page; the repository CLAUDE.md project list now names Purchasing. Invalidated: none. Deferrable: none (SPB-284, SPB-287 stay ready). Assumptions: no decision records exist. Proof copy `C:\Users\Josh\Mendix\spb-288-proof` kept, like the other proofs.
