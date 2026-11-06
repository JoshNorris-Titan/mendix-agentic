# plans/ — reviewable execution plans

In the DataConnect project Claude is a **planner**: it investigates issues read-only and writes
a plan here for **Josh** to execute (in Studio Pro), then verifies the result.

## Convention
- One plan per ticket / issue: `DC-<ticket>-<short-desc>.md`.
- Each plan should be executable by Josh **without** Claude:
  - the change step by step (which module / entity / microflow / OData service; what to add or modify),
  - **acceptance criteria as concrete assertions** (e.g. "CATALOG shows `X:Type` on
    `DataConnect.Y`", "OQL `Z` returns N rows"),
  - risks / gotchas — especially **downstream impact** on apps that embed the DataConnect module.
- After Josh executes, Claude re-runs the acceptance checks (read-only) and reports gaps.

## Note on version control
This directory is **gitignored** (kept out of the shared Mendix Teamserver repo) and is
captured by the external backup at `C:\Users\Josh\dataconnect-agentic-config`.
