---
id: SPB-169
title: "WebCoQuote's own lint rules never load: move them beside the app"
type: bug
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [webcoquote]
depends_on: []
requested_by: 
---

# SPB-169 — WebCoQuote's own lint rules never load: move them beside the app

## Context

Found by SPB-129 (2026-11-04). mxcli loads a project's Starlark lint rules only from .claude/lint-rules beside the .mpr. WebCoQuote keeps its 29 rules only in its workspace (C:\Users\Josh\Mendix\WebCoQuote\.claude\lint-rules), so every lint it has run saw Mendix's built-in rules alone: 63 findings on wq-proof, 453 with the rules beside the app. Suite 1.14.0's lint-register.mjs now reports MISPLACED there, so with lint.enabled the pre-commit check (step L) and a hands-off Gate 6 stop as untrusted until the rules move. Sales-main already keeps /.claude/ out of its history (.git/info/exclude), so the copy never reaches Sales-main.

## Acceptance criteria

- [x] WebCoQuote's rules are in `Sales-main\.claude\lint-rules`, outside Sales-main's history (confirmed with `git check-ignore`), and the workspace copy is removed or left as a pointer
- [x] `lint-register.mjs` on WebCoQuote reports no `MISPLACED`, and a saved lint run shows the project's own rules firing (CUSTOM / CONV / QUAL ids, not only the built-in ones)
- [x] Its register's turned-off rules match the `.star.off` files beside the app, and Josh has seen the new count of unaccepted findings (453 on wq-proof) with a plan for them: accept by rule, fix, or a follow-up ticket

## Notes
- 2026-11-05 Gate 1 approved (planning/reviews/spb-169-gate-1.html): move the rules, leave a pointer note; one decision per rule on the evidence page.
- 2026-11-05 Moved: 29 files copied to `Sales-main\.claude\lint-rules`; `git check-ignore -v` gives `.git/info/exclude:8:/.claude/` for each. Workspace `.claude\lint-rules` now holds only `MOVED.md`.
- 2026-11-05 `lint-register.mjs` now says `RESULT the register is complete` (was MISPLACED, exit 1). The first lint run used a fast-mode catalog (361 findings, BLIND); after a full catalog build (`mxcli search`), the run is full mode: 567 findings, CONV/QUAL/CUSTOM/DESIGN/SEC004-008 firing. Saved in `planning/reviews/spb-169-evidence/` (wq-lint.txt, wq-lint.json, wq-register.txt: 567 not accepted, exit 3).
- 2026-11-05 Evidence page with one decision per rule: planning/reviews/spb-169-evidence.html. Josh approved every rule as recommended (2026-11-05).
- 2026-11-05 Applied: 9 rules turned off beside the app (QUAL002, CONV001-006, CONV008, CONV009) with register rows; 3 built-ins accepted (MPR008 with `*`; MPR001, MPR003 narrowed to today's elements after review); 61 element rows for the rules kept on (DESIGN001, CUSTOM001/002, CONV015-017, QUAL001/003) and the security findings (CONV007, SEC001/003/004/005/008, pointing at SPB-180). CONV013 left unaccepted on purpose, to be fixed on SPB-181. Re-run (full mode, `spb-169-evidence/wq-lint-after.txt`): 254 findings, 228 accepted, 26 open, all CONV013; `wq-register-after.txt` shows 11 OFF rows matching the 11 `.star.off` files, no UNRECORDED/STALE, exit 3 only for CONV013. Follow-ups filed: SPB-180, SPB-181, SPB-182.
- 2026-11-05 Fresh-context review (no session context): 8 findings, all acted on. MPR001/MPR003 `*` narrowed to today's elements; DESIGN001 reasons fixed for the five SalesQuotation entities; register line endings back to LF; evidence page's 361 wording corrected (a fast-mode run after the move, not a before count); acceptance criteria written for SPB-180/181/182. The 'accepted for now' security rows stay as Josh chose, made accountable by SPB-180's criteria. Re-check: 254 findings, 228 accepted, 26 open (all CONV013), exit 3 (`wq-register-after.txt`).
