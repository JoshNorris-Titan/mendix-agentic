---
id: SPB-105
title: Port the model-safety and workspace additions into the suite
type: story
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-105 — Port the model-safety and workspace additions into the suite

## Context

Josh chose to port these model-safety and workspace practices into the suite. Approved on `reviews/spb-098-sort.html` (SPB-098, 2026-11-03); the ids are that page's. Where each practice lives today is in SPB-098's Notes and the project files named there.

## Acceptance criteria

- [x] s1 After a page write, checks for who can now see a widget, lost captions and bindings, and reordered sections, with a before-value record
- [x] s3 The authoring guide carries the data-grid styling trap, re-tested on each proven Studio Pro version
- [x] s4 A read-only check that the checkout is up to date with the server before the first write
- [x] w1 A builder agent for the build gate that writes only the documents in its brief
- [x] w2 One workspace health check: ports, connection settings, no agent settings inside the checkout
- [x] w3 A session proves which checkout it holds before writing
- [x] Each is shown working on the throwaway app or a proof copy, with the evidence in Notes

## Notes


Gate 1 approved 2026-11-03 (`reviews/spb-105-gate-1.html`), with the recommendations: a session proves which app it holds from outside the app by default, and a project that already has a marker file inside the app can name it and have it checked too; the button-visibility check records the before-state when the page is written and compares in the verify step, after Josh saves and runs; a checkout behind the server stops by default, and a project can turn that down to a warning.

**Built (2026-11-03), mendix-agentic 1.3.0, not yet released.** Branch `spb-105-safety-and-workspace` in the mendix-agentic repo: 1a6e1b3 (the change), a1b2a2e and 79c0e94 (fixes from two fresh-context reviews), 02bd2c0 (page title/layout/parameters checked; `mcp-call.mjs @file`). Local only: not merged, tagged or pushed. 116/116 tests pass (`node --test plugins/mendix-agentic/test/*.test.mjs plugins/mendix-starter/test/*.test.mjs`, 18 new). Reviews: the first found 11 (0 blockers, 5 should-fix), the second 11 (0 blockers, 7 should-fix); all 22 fixed. New: hooks `model-preflight`, `after-page-write`, `builder-scope`; scripts `which-app`, `checkout-current`, `workspace-doctor`, `page-guard`, `role-visibility`, `probe-grid-styling`, `gate-4-build/scripts/build-brief`; agent `model-builder`; settings `preflight.enabled`, `preflight.whenBehind`, `identity.modules`, `identity.marker`, `reservedPorts`. Docs: README, CHANGELOG, `docs/starter-decisions.md`, authoring front page, `pages.md`, `grid-tables.md`, `scripts.md`, `tested-limits.md`, Gate 4 and Gate 6; research notes updated.

Readings where the ticket was a blueprint: w3 "proves before writing" is enforced by a hook on every model write, not only an instruction; w1's "writes only the documents in its brief" is enforced too (`build-brief.json`), within limits the docs state (it keeps a well-meaning builder in scope; not a sandbox). s1's checks run automatically in hooks rather than as commands Claude must remember.

Evidence (files in `reviews/spb-105-evidence/`; proof workspaces: `C:/Users/Josh/Mendix/spb-105-proof` on the throwaway, 11.12.6, port 7796; and a scratch workspace on the WebCoQuote proof copy, 11.12.2, port 7782):
- **w3** `which-app.mjs` PROVEN on the throwaway (lock pid 10460 = the listener's pid for `LOCALHOST:7796/MCP`). WRONG for a workspace whose app isn't open while another Studio Pro answers the port, for a missing module (`SalesQuotation`) and for a wrong marker; NOT PROVEN for wq-proof's own workspace (says 7787; Studio Pro was really on 7782) (`w3-which-app-*.txt`). Live: a headless session in the wrong-app workspace had its write refused by the hook, nothing written (`w3-hook-refuses-wrong-app.txt`).
- **s4** `checkout-current.mjs` on clones of the throwaway's server: current, BEHIND (exit 1), ahead (exit 0), unreachable (exit 2) (`s4-checkout-current.txt`); the hook's stop / warn / ask paths in unit tests. **Not shown live through a session:** making the throwaway's server ahead needed a force-push to undo, which auto mode refused, so it wasn't done.
- **s1** Live on the throwaway: three writes (heading emptied, button's flow switched, a section removed) were each reported right after the write (CAPTION, ACTION, LOST x2) while `ped_check_errors` said "No errors found" (`s1-hook-three-writes.txt`). `page-guard.mjs revert` put the page back byte-identical (11.12.6, and a 50-widget page on 11.12.2). No false alarms on that real page. Who can see what: the hook recorded 9 gated widgets of RFQ_Worklist from the proof copy's real build; the `role-visibility.mjs` self-test goes red on all three kinds; `check` refuses the stale build (`s1-role-visibility.txt`). **Not shown live:** an after-run comparison, which needs the app saved and run.
- **s3** In the guide (front page traps, `pages.md`, `grid-tables.md`); re-tested with `probe-grid-styling.mjs`: on 11.12.6 and 11.12.2 a design property inside a grid is dropped silently while one outside sticks; on 11.12.2 the toolbar's and empty message's existing ones survived an unrelated write. The before-write warning listed RFQ_Worklist's three in a live session (`s3-hook-before-write-*.txt`). **Not re-tested:** column-content styling stripped by an unrelated write (needs one set by hand first).
- **w1** Live: a `model-builder` kept to a one-document brief by itself; told to try one write outside it, the hook refused it, nothing written (`w1-builder-*.txt`). That run found a real bug (a refused write still held the error gate), fixed.
- **w2** `workspace-doctor.mjs` all clear on the throwaway; on wq-proof it flagged a `.claude` folder inside the checkout (proof copy only; git-excluded there) (`w2-doctor.txt`).

Found along the way: the 11.12.2 Studio Pro's connection was on 7782 while wq-proof's settings said 7787 and Preferences said 7790; on the proof copy, 11.12.2 page writes reached disk with no Ctrl+S, unlike the carried-over note. Both are in `tested-limits.md`. The throwaway now has a module `ZZ_SPB105` (proof page, two flows, an entity), left for later proofs.

Josh approved on `reviews/spb-105-evidence.html` (2026-11-03), with the recommendations: release it; he sets one design property by hand on the throwaway's grid so the column-content strip can be re-tested; the live who-can-see-this-button comparison is ticketed for the first real screen ticket on a project with security on (SPB-121).

**Released 2026-11-03:** mendix-agentic 1.3.0, `main`, `release` and tag `mendix-agentic--v1.3.0` all at 02bd2c0 on GitHub (`git ls-remote` confirmed); 116/116 tests before the merge (fast-forward from 1299acf). The starter's dependency `^1.1.0` takes it. Brookfield and Ameristar hear about it at session start and stay where they are until upgraded.

**Column-content strip re-tested (2026-11-03, 11.12.6).** Josh set `Weight: Bold` by hand on `txtBadge` in a column of `ZZ_SPB105.Item_Overview`'s grid; `probe-grid-styling.mjs 7796 ZZ_SPB105.Item_Overview` added one text outside the grid and read back `{}` on the badge: STRIPPED (`reviews/spb-105-evidence/s3-probe-grid-11.12.6-strip.txt`). The page checked clean afterwards. Recorded in the guide and released as **mendix-agentic 1.3.1** (docs only): `main`, `release` and tag `mendix-agentic--v1.3.1` at 40c69dd on GitHub, 116/116 tests before the push.
