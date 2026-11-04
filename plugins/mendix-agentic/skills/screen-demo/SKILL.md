---
name: screen-demo
description: Record a short captioned video of a change working in the real app (the local run), signed in as each role the change touches, in a hidden browser so nothing takes over Josh's screen; saved privately under Desktop\artifacts\recordings (or the project's screenDemo.dir) and opened for him. Runs when Gate 5 closes, before Gate 6, and its stills are Gate 6's look at the changed screens. Use at the end of Gate 5, or when Josh says "/screen-demo", "record a demo", "make a video of it working", "show me it working" as a video.
---

# Screen demo — a captioned recording of the real app

A headless Playwright browser signs in to the **local run of the app**, follows the path the plan
agreed, and records a video with a caption bar. Nothing appears on Josh's screen until the
finished file opens.

## When

- **At the end of Gate 5**, after every finding is fixed, refuted or escalated, and before Gate 6.
  Gate 6's look at the changed screens (its step 3) uses this video's stills instead of signing
  in again.
- **Skipped**, with one line saying so, when nothing a user sees changed, or Gate 5 was skipped
  (nothing in the checkout changed). A styling-only change is reviewed and, when a user sees it,
  recorded.
- If Gate 6 then fixes anything on a recorded screen, record that part again before Gate 7.

## Rules

- **Local app only.** The scripts refuse any URL that is not this machine. Never a Cloud
  environment.
- **Seats.** The local run allows **5 sessions at once**, and a browser closed without signing
  out keeps its session until it times out (measured on 11.15). The library pairs every sign-in
  with a sign-out and `run()` signs out even when a step fails. Josh's own browser session counts
  too. If sign-in fails with every account, restart the app (`mendix_app` stop, then run; poll
  `status`): a restart frees every seat. Never loop on sign-in.
- **Password.** The local value of `Core.CONST_TestAccountPassword`: `MX_TEST_PASSWORD` when set,
  otherwise `.claude/state/test-account-password` (generated at setup, gitignored). Never print
  it, copy it into a script, or put it in a caption. Neither present: park the demo and tell Josh.
- **Accounts** are the Core 996 `OneAccountPerRole` seed: `<role>.1@example.invalid`. If sign-in
  says they don't exist, the seed has not run on this database; that is Josh's step (Test
  Utilities page, as Administrator), or Claude runs it on camera in an Administrator demo.
- **Private.** Recordings live only under `<screenDemo.dir>\<project>\<ticket>\`
  (`screenDemo.dir` in `.claude/mendix-project.json`, default `Desktop\artifacts\recordings`).
  Never attach, upload or post them; Gate 7 cites the local path only.
- **Captions tell the truth** in plain language (Gate 1 vocabulary: what the person sees and does,
  no page, flow, entity or widget names). Where the local run can't show something (mail isn't
  sent, scheduled events don't run, SSO isn't configured), the caption says so and says what
  happens in a real environment.

## Steps

1. **The path.** Take it from the plan's **Demo** line (Gate 2): the roles, the path through the
   feature, the one edge case. No Demo line: derive it from the requirements and say so in the
   report.
2. **App up.** `mendix_app` `status`; if it isn't running, `run` and poll. Use the `appUrl` it
   returns: pass it as `MX_APP_URL` (the port moves between runs) unless `localAppUrl` in
   `.claude/mendix-project.json` already matches.
3. **Write the script** in `$CLAUDE_JOB_DIR/tmp/<name>.mjs` (never in the checkout or the
   mirror). The helper API and a worked example are in `reference/writing-a-demo.md`. The import
   is a `file:///` URL of `${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/demo-lib.mjs`.
   One video per role, 30–90 seconds: the path, then the edge case.
4. **Run it** from the workspace root, so the library finds the workspace:
   `node "$CLAUDE_JOB_DIR/tmp/<name>.mjs"`. It prints the saved path and any page errors.
5. **Check it.** One contact sheet per video:
   `node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/contact.mjs" <video.webm> "$CLAUDE_JOB_DIR/tmp/<name>.png" 9`
   and Read the PNG. For a closer look, `frames.mjs <video.webm> <outDir> [N]` writes single
   stills. Re-record when a step missed, a caption covers what it describes, a caption isn't
   true, or a page error was printed.
6. **Open it** for Josh: `Start-Process "<path>.webm"`.
7. **Report**, in the quiet-mode shape, and keep it for Gate 6's SCREENS line:
   ```
   DEMO   <path> — <role> — <numbered list of what the video shows>
   NOT SHOWN  <what the local run could not show, and why>
   ```
   Then Gate 6.

## Troubleshooting

- **SIGN-IN FAILED** with a "Sign in failed." message: wrong password, account not seeded, or 5
  sessions open. With no message, right after a start: the runtime was not ready; the library
  retries once.
- **Combo box won't open**: click `.widget-combobox-input-container`, not the input (`pick` does).
- **Multi-select menu stays open** and blocks the next click: `pick` clicks the popup header after
  Escape.
- **Wide grids hide the last columns** at 1440px: scroll the grid sideways before a caption talks
  about them (`reference/writing-a-demo.md`).
- **Blank video**: the app was down or the URL's port was wrong; step 2.
- MP4/GIF only if Josh asks (needs a full ffmpeg; Playwright's bundled one is VP8-only).
