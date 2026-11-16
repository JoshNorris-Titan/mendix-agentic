# plans/ — reviewable execution plans

In the Purchasing project Claude is a **planner**: it investigates issues read-only and writes
a plan here for **Josh** to execute (in Studio Pro / mxcli), then verifies the result.

## Convention
- One plan per ticket / issue: `PUR-<ticket>-<short-desc>.md`.
- Each plan should be executable by Josh **without** Claude:
  - the change step by step (which entity / microflow / page; what to add or modify),
  - **acceptance criteria as concrete assertions** (e.g. "CATALOG shows `X:Type` on
    `PurchaseApprovals.Y`", "OQL `Z` returns N rows"),
  - risks / gotchas to watch.
- After Josh executes, Claude re-runs the acceptance checks (read-only) and reports gaps.

## Note on version control
This directory is **gitignored** (kept out of the shared Mendix Teamserver repo) and is
captured by the external backup at `C:\Users\Josh\purchasing-agentic-config`.
