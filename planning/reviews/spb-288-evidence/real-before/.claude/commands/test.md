# Test

Run and extend the E2E suite in `tests/`. This is **Gate 3** of the loop — it happens *after*
Josh has accepted the change, not as part of building it.

> **`tests/` does not exist yet on this project.** TitanTime's equivalent setup uses bash scripts
> driven by `mxcli playwright verify` plus a shared `tests/lib/_login.sh` helper — the pattern
> below mirrors that, but the directory, login helper, and first tests need to be created before
> this command is usable here. Until then, verify manually per `run-app.md` / `test-app.md`.

## The suite (once set up)

`tests/` holds bash scripts driven by **`mxcli playwright verify`**, which opens one shared
browser session and treats a non-zero exit as FAIL. There is no `playwright.config.ts` and these
are not TypeScript specs.

```bash
mxcli playwright verify tests/verify-smoke-login.test.sh     # one test
mxcli playwright verify tests/verify-*.test.sh               # the suite
```

- **Naming:** `verify-<slug>.test.sh`; ticket work uses `verify-pur<ticket>-<case>.test.sh`.
- **Login:** `source "$(dirname "$0")/lib/_login.sh"` then a login helper (e.g. `pur_login "$USER"
  "<landing text>"`) — model it on the actual login page (OIDC/MendixSSO in production, but local
  F5 runs typically use forms login; confirm the real local flow before writing the helper).
- **Env:** e.g. `PUR_BASE_URL`, `PUR_ADMIN_USER`, `PUR_ADMIN_PASS` (localhost defaults for an F5 run).
- **Assertions:** `eval` + `grep`, exiting non-zero on failure; end with a `PASS: <name> — …` line.

## Two jobs, in order

1. **Regression** — run the existing suite, confirm the change didn't break it. A test that
   breaks because behaviour *legitimately* changed gets updated. A test that breaks because the
   change was wrong goes back to Josh — never "fix" it by loosening the assertion.
2. **Cover the acceptance criteria** — add or extend a test so each criterion from the approved
   plan is actually asserted. If a criterion can't be reached through the UI, say so instead of
   writing a test that passes without proving it.

## Prerequisites

- **The app is running locally** — Josh presses **F5** in Studio Pro (local Jetty + HSQLDB, no
  container). You don't start it. If it isn't up, ask; don't try to boot it.
- The running app reflects the model **as of that F5**, not your unsaved MCP edits. A UI test
  proves nothing about a change Josh hasn't saved and re-run.
- Default URL `http://localhost:8080` (confirm against App Settings → Configurations → Server).

## Quick Start

```bash
playwright-cli open http://localhost:8080
playwright-cli snapshot
playwright-cli run-code "document.querySelector('.mx-name-widgetName') !== null"
playwright-cli screenshot
playwright-cli close
```

## Login

Confirm the real local login flow (forms vs SSO) before scripting it — snapshot the page and
read the actual element ids/selectors rather than assuming.

## Full workflow

```bash
# 1. Model change via MCP (ped_* tools) + ped_check_errors     <- you
# 2. Ctrl+S, then F5 in Studio Pro                              <- Josh
# 3. Drive the UI
playwright-cli open http://localhost:8080
playwright-cli snapshot
# ... interact and verify ...

# 4. Data assertions against the running app
mxcli oql --direct --host localhost --port <admin-port> --token '<m2ee-pass>' \
  --json "SELECT Name FROM PurchaseApprovals.SomeEntity"

# 5. Close
playwright-cli close
```

## Tips

- `.mx-name-*` selectors are stable; auto-generated names (`textBox1`) are not — name widgets
  explicitly when you create them.
- `run-code` with `throw new Error()` gives you assertions inside scripts.
- `state-save`/`state-load` persists login across verifications.
- `--headed` to watch it, `screenshot` to capture visual state.
- Full reference: skill `test-app`. Committed E2E specs would live in `tests/` once created.
