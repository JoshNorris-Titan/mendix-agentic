---
id: SPB-233
title: Session start warns when the session runs from the Mendix checkout instead of the workspace
type: story
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-233 — Session start warns when the session runs from the Mendix checkout instead of the workspace

## Context

From SPB-218 (2026-12-18). An empty .claude/agent-memory/mendix-agentic-model-reviewer/ in Ameristar Orion X's checkout shows a session once ran (or cd'd) into main\. Files written under the checkout can ship with the app. SPB-218 made the doctor name the risk and made the reviewer guard refuse a memory note when the session's project folder holds the .mpr. A session-start check would tell the main session itself.

## Acceptance criteria

- [x] Session start warns the main session when it runs from the Mendix checkout or a folder inside it, naming the checkout and the workspace to start from, even where the folder has no suite settings.
- [x] No warning at a workspace's own top level, in a non-Mendix folder under a stray parent .mpr, at the top of a workspace that is its own checkout (checkout "."), or where keepInCheckout lists .claude.
- [x] The check lives in lib/session-checkout.mjs and the reviewer guard shares it; the guard never refuses less than SPB-218's rule did.
- [x] The README states both rules and the known limit, and the hook, core and settings tests pass.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `planning/reviews/SPB-233-evidence/round2-reviewer-probe-ss.txt`: "checkout", "nested" and "checkout-dot-sub" give "WARNING: this session runs from the Mendix checkout (... is the app's checkout ...)". `round3-reviewer-probe233.txt`: start=WARN for ws1/main, ws1/main/javasource, ws2/apps/main, ws8/main and the others under a checkout.
- Criterion 2: `round2-reviewer-probe-ss.txt`: ws-with-spaces, ws-under-stray-parent-mpr, non-mendix-under-stray, checkout-dot, keep-checkout, nested-checkout-kept-by-ws, ws-holds-stray-mpr and home-stray all warn false. `round3-reviewer-probe233.txt`: start=- at ws1, ws2, ws8 and the workspace tops.
- Criterion 3: `round3-reviewer-probe233.txt`: base (SPB-218) and new guard answers agree on all 37 folders probed (second git checkout, a checkout with its own settings, SVN subfolder, nested checkouts). File `plugins/mendix-agentic/lib/session-checkout.mjs`.
- Criterion 4: `plugins/mendix-agentic/README.md:113` (keepInCheckout row: the guard rule, the session-start rule, the known limit). `round3-hooks.txt` 43/43 and `round3-hooks-core-settings.txt` 74/74, 0 fail.
- Commits: 084701f4, 5c9a2e66 (review round 1: a workspace's settings decide which folder is the checkout), 106c9121 (review round 2: guard = SPB-218's rule or the settings rule; warn where the folder or its git top holds an .mpr). Merged to main as 6464d4d0 (with SPB-235 and SPB-232).
- Review: 3 rounds. Round 1 partly met: a false warning under a stray parent .mpr, "." edge cases, and unknown whether the hook loads in the checkout; fixed. Round 2 met with a caveat: the guard then refused less than base (a second git checkout, a checkout with its own {} settings, SVN subfolders); fixed in round 3.
- Known limits (README:113): a session started in the checkout doesn't read the workspace's `.claude/settings.json`, where the suite is turned on, so the warning shows there only where the suite is turned on some other way (such as user settings). A folder inside an SVN checkout, or any non-git checkout no workspace names, is refused by the guard but not warned about.
