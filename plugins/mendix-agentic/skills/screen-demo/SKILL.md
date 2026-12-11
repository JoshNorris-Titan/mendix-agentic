---
name: screen-demo
description: Record a short captioned video of a change working, in a hidden browser so nothing takes over Josh's screen; saved privately under Desktop\artifacts\recordings and opened for him. What it records is the project's screenDemo.target — the local app after the work (default; recorded when Gate 4 closes, and its stills are Gate 5's look at the changed screens), or a deployed environment (development, sandbox or test; recorded by cloud-dev-proof after a deploy, or when Josh asks for it). Use at those points, or when Josh says "/screen-demo", "record a demo", "make a video of it working", "show me it working" as a video, "do the demo from dev".
---

# Screen demo — a captioned recording

A headless Playwright browser signs in, follows the path the plan agreed, and records a video with a
caption bar. Nothing appears on Josh's screen until the finished file opens.

## What it records

`screenDemo.target` in `.claude/mendix-project.json` (README → settings):

| Target | What | When it records |
|---|---|---|
| `app` (default) | the local run of the app, after the work | when Gate 4 closes, before Gate 5; needs the project to allow running the app (`allowRunApp`) |
| `deployed` | a deployed development, sandbox or test environment, `screenDemo.deployed.url` | once that environment runs the change: by `cloud-dev-proof` when `cloud.proofOnDev` is on, otherwise Gate 6 lists it as owed and it is recorded when Josh asks |

Whatever the setting, the deployed environment is recorded when Josh asks for "dev" (or
`cloud-dev-proof` runs) and `screenDemo.deployed.url` is set.

**Skipped**, with one line saying so, when nothing a user sees changed. A styling-only change that a
user sees is recorded. If a later gate fixes anything on a recorded screen, record that part again.

**Playwright and its Chromium** live in one folder for every project:
`%LOCALAPPDATA%\mendix-agentic\playwright` (or the folder `MENDIX_PLAYWRIGHT_DIR` names). Missing,
every script stops with `NO-PLAYWRIGHT` and the commands that install them; run those once.

## Rules

- **Never production.** `app` only accepts this machine; `deployed` only the configured address
  (https, no user name or password in it; `<cloud.subdomain>-<environment>.mendixcloud.com`, which
  needs `cloud.subdomain` set and an environment not named production or prod, or
  `<app>-sandbox.mxapps.io`; never a custom domain). Only the address's origin is used.
- **Private.** Recordings live only under `Desktop\artifacts\recordings\<project>\<ticket>\`. Never attach, upload or post them; Gate 6 cites the local path only.
- **Captions tell the truth** in plain language (Gate 1 vocabulary: what the person sees and does, no
  page, flow, entity or widget names). Where the target can't show something, the caption says so and
  says what happens in the real app: the local run's limits below.
- **Passwords** are never printed, copied into a script or captioned.

### The local app (`app`)

- **Seats.** The local run allows **5 sessions at once**, and a browser closed without signing out
  keeps its session until it times out (measured on 11.15). The library pairs every sign-in with a
  sign-out and `run()` signs out even when a step fails. Josh's own browser session counts too. If
  sign-in fails with every account, restart the app (`mendix_app` stop, then run; poll `status`).
  Never loop on sign-in.
- **Password.** `MX_TEST_PASSWORD` when set, otherwise `.claude/state/test-account-password`
  (generated at setup, gitignored). Neither present: park the demo and tell Josh.
- **Accounts** are the Core 996 `OneAccountPerRole` seed: `<role>.1@example.invalid`. If they don't
  exist, the seed hasn't run on this database; that is Josh's step (Test Utilities page, as
  Administrator), or Claude runs it on camera in an Administrator demo.
- The local run can't show mail being sent, scheduled events or SSO; say so in a caption.
- **Running the app isn't allowed** (`allowRunApp` false): don't record; say so, and list the clicks
  for Josh to try instead.

### A deployed environment (`deployed`)

- **Where and how to sign in come from settings:** `screenDemo.deployed.url`, and the sign-in page's
  path and fields (`signInPath`, `usernameField`, `passwordField`, `signInButton`; defaults are the
  standard `login.html`). `signIn(username, caption, { password })` types the username visibly; the
  password comes from the caller or the env variable `screenDemo.deployed.passwordEnv` names
  (default `MX_DEV_PASSWORD`). Every sign-in is signed out again by `finish()`/`run()`.
- **Look, don't change.** `click()` refuses, with `LOOK-ONLY`, a control whose caption or widget name
  reads like a change (Approve, Submit, Save, Delete, New, Cancel, Yes, Proceed, Export, Send, Forgot
  password, ...) and any control with no caption (an icon can't be told apart); `ok()` refuses a box
  that asks a question. Both go ahead for an account in `screenDemo.deployed.changeAccounts` (the
  project's own test accounts). Navigate with `go()` where a click is refused. It is a seatbelt, not
  a sandbox: `type`, `pick`, `radio` and `dbl` aren't checked (a field's on-change action can save),
  and **`d.page` bypasses it: never click through it there**. Everyone else's data there is real.
- Data comes from the environment as it is: find the case first with a short probe script that
  records nothing worth keeping, then delete the probe's video.
- An "An error occurred" box is a finding: pull the environment's log (`check-logs`) and report it
  rather than recording around it.

## Steps

1. **The path.** From the plan's **Demo** line (Gate 2): the roles, the path, the one edge case. No
   Demo line: derive it from the requirements and say so in the report. **Start screens:** when
   the Demo line lists them (a flow that opens or returns to a page at its end), record the flow
   once from **each** listed screen, and let the captions name the start screen in plain words
   ("Closing it from the quote") and say where the person lands. A listed screen not recorded is
   named under NOT SHOWN with why.
2. **Target up.** `app`: `mendix_app` `status`; if it isn't running, `run` and poll, and pass its
   `appUrl` as `MX_APP_URL` unless `localAppUrl` already matches. `deployed`: the environment runs
   the build that carries the change (`cloud-dev-proof` step 1).
3. **Write the script** in `$CLAUDE_JOB_DIR/tmp/<name>.mjs` (never in the checkout), with the
   **Write** tool (an apostrophe in a caption breaks a shell heredoc). The helpers and an example
   per target are in `reference/writing-a-demo.md`. The import is a `file:///` URL of
   `${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/demo-lib.mjs`. One video per role, 30–90 seconds:
   the path, then the edge case.
4. **Run it** from the workspace root, so the library finds the workspace:
   `node "$CLAUDE_JOB_DIR/tmp/<name>.mjs"`. It prints the saved path and any page errors. Several
   videos run one after another, never in parallel. **The sign-in is cut off:** once saved, the video
   is cut so it opens where the first sign-in finished, on that sign-in's caption; which account
   signed in isn't shown. A later sign-in (switching people) stays in. `d.mark()` starts the video
   somewhere else; `startDemo({ cutSignIn: false })` keeps the sign-in. A `NOT CUT` line means the
   cut failed and the uncut video was kept: say so in the report, or cut it by hand with
   `node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/trim.mjs" <video.webm> <seconds>`.
5. **Check it.** One contact sheet per video:
   `node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/contact.mjs" <video.webm> "$CLAUDE_JOB_DIR/tmp/<name>.png" 9`
   and Read the PNG (`frames.mjs <video.webm> <outDir> [N]` for single stills). Re-record when a step
   missed, a caption covers what it describes, a caption isn't true, or a page error was printed.
6. **Open it** for Josh: `Start-Process "<path>.webm"`.
7. **Report**, in the quiet-mode shape, and keep it for the gate that asked (Gate 5's SCREENS line,
   or `cloud-dev-proof`'s EVIDENCE.md):
   ```
   DEMO   <path> — <target> — <role> — <start screen, when the Demo line lists them> — <numbered list of what the video shows>
   NOT SHOWN  <what this target could not show, and why>
   ```

## Changes outside the page

A favicon or the tab's title has nothing to film in a headless browser, which has no frame.
`d.tab()` draws the browser tab over the page from the page's own icon and title, and keeps it up to
date across page loads (`d.tab(false)` removes it). Say so in a caption: "tab drawn on top: the
recording has no browser frame". Works on every target.

## Troubleshooting

- **NO-PLAYWRIGHT**: Playwright or its Chromium isn't in the suite's folder; run the commands the
  message gives, once.
- **SIGN-IN FAILED** (app) with a "Sign in failed." message: wrong password, account not seeded, or
  5 sessions open. With no message right after a start, the runtime wasn't ready; the library
  retries once. (Deployed) wrong account or password, or the sign-in fields in settings don't match
  the environment's sign-in page.
- **LOOK-ONLY**: the click would change data in the deployed environment. Use a change account, or
  don't show that step.
- **Combo box won't open**: click `.widget-combobox-input-container`, not the input (`pick` does).
- **Multi-select menu stays open** and blocks the next click: `pick` clicks the popup header after
  Escape.
- **Wide grids hide the last columns** at 1440px: scroll the grid sideways before a caption talks
  about them (`reference/writing-a-demo.md`).
- **Blank video**: the target was down or the URL was wrong; step 2.
- **NOT CUT**: Playwright's ffmpeg is missing (`npx playwright install ffmpeg` in the suite's Playwright
  folder) or failed; the uncut video is kept. `trim.mjs` cuts it by hand.
- MP4/GIF only if Josh asks (needs a full ffmpeg; Playwright's bundled one only reads and writes VP8 or VP9 WebM).
