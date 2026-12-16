---
name: screen-demo
description: Record a captioned video of a Mendix app in a hidden browser, so nothing takes over Josh's screen. Three kinds — proof that a ticket's change works (recorded when Gate 4 closes, or by cloud-dev-proof on a deployed environment; private), a feature demo for a client, product owner or sprint review, and a step-by-step how-to tutorial for the people who use the app (both shareable once Josh approves, with title and end cards, subtitles, a step list and an MP4 copy). Also joins videos into one release video, shows a change before and after, and looks at screens without recording. Use at those gates, or when Josh says "/screen-demo", "record a demo", "make a video of it working", "show me it working" as a video, "do the demo from dev", "make a tutorial", "record a how-to", "walkthrough video", "onboarding video", "demo the new feature", "make a release video". Not for a single screenshot (browser tools), and never production.
---

# Screen demo — a captioned recording

A headless Playwright browser signs in, follows a path, and records a video with a caption bar, a
drawn pointer and click marks. Nothing appears on Josh's screen until the finished file opens.

## Which kind

Pass `kind` to `startDemo`. The kind decides where the path comes from, what the captions say, who
may see the video, and how long it should be.

| Kind | For | The path comes from | Length | Saved to |
|---|---|---|---|---|
| `proof` (default) | Josh: a ticket's change works | the plan's **Demo** line (Gate 2) | 30–90 s | `Desktop\artifacts\recordings\<project>\<ticket>\` (private) |
| `demo` | a client, product owner or sprint review: what's new | Josh's request or the release notes: the outcome and why it helps | 60–120 s, one story | `Desktop\artifacts\demos\<project>\[<folder>]\` |
| `tutorial` | the people who use the app: how to do one task | the task the user is trying to do, start to result | about 45–60 s, **one task, one role** | `Desktop\artifacts\tutorials\<project>\[<folder>]\` |

- **proof** shows the path, then the one edge case; says what a target can't show (NOT SHOWN);
  is skipped, with one line saying so, when nothing a user sees changed.
- **demo** and **tutorial** need no ticket (`folder` groups them: a release, a help page). They
  take `title` (a title card where the video starts) and `end` (an end card), and get an `.mp4`
  copy that plays in PowerPoint and Teams. They show only the happy path to a visible result:
  no edge cases, no "not in this demo", no developer words ("no error", "nothing is processed").
  A tutorial ends on the finished result, never on Cancel, a deletion or the sign-in page.
- A tutorial that needs a second role ("then HR approves it") says so in a caption and stops; the
  other role's part is its own tutorial.

## What it records

`screenDemo.target` in `.claude/mendix-project.json` (README → settings):

| Target | What | When it records |
|---|---|---|
| `app` (default) | the local run of the app, after the work | when Gate 4 closes, before Gate 5; needs the project to allow running the app (`allowRunApp`) |
| `deployed` | a deployed development, sandbox or test environment, `screenDemo.deployed.url` | once that environment runs the change: by `cloud-dev-proof` when `cloud.proofOnDev` is on, otherwise Gate 6 lists it as owed and it is recorded when Josh asks |

Whatever the setting, the deployed environment is recorded when Josh asks for "dev" (or
`cloud-dev-proof` runs) and `screenDemo.deployed.url` is set. Demos and tutorials usually look
better on a deployed environment (real-looking data) than on the local seed.

If a later gate fixes anything on a recorded screen, record that part again.

**Playwright and its Chromium** live in one folder for every project:
`%LOCALAPPDATA%\mendix-agentic\playwright` (or the folder `MENDIX_PLAYWRIGHT_DIR` names). Missing,
every script stops with `NO-PLAYWRIGHT` and the commands that install them; run those once. A full
ffmpeg (for MP4, GIF, reels) is installed into that folder automatically the first time one is
needed (`npm install ffmpeg-static@5`); `MENDIX_FFMPEG` names another.

## Rules

- **Never production.** `app` only accepts this machine; `deployed` only the configured address
  (https, no user name or password in it; `<cloud.subdomain>-<environment>.mendixcloud.com`, which
  needs `cloud.subdomain` set and an environment not named production or prod, or
  `<app>-sandbox.mxapps.io`; never a custom domain). Only the address's origin is used.
- **Who sees it.** Proof recordings live only under `Desktop\artifacts\recordings\<project>\<ticket>\`. Never attach, upload or post them; Gate 6 cites the local path only.
  Demos and tutorials are made to be shared, **by Josh, once he has watched them**: Claude never
  uploads, attaches or posts one itself.
- **Captions tell the truth** in plain language (Gate 1 vocabulary: what the person sees and does, no
  page, flow, entity or widget names). Where the target can't show something, the caption says so and
  says what happens in the real app: the local run's limits below.
- **What's on screen is part of the video.** Demos and tutorials never show test names ("E2E…",
  "Manual…", "Renamed…", "Seeded…"), real colleagues' names or email addresses, or clutter (a chat
  bubble, a release banner, a feedback tab). Keep them off camera with the project's
  `screenDemo.hide` and `screenDemo.mask` settings (or `startDemo({ hide, mask })`), by picking
  records whose names read as real, or by making demo data in `setup` (below). The finished run
  lists what it still saw under `ON SCREEN`.
- **Nothing real happens in a tutorial or demo.** No email sent, no file exported or uploaded for
  real, no record left half-made. Stop at the confirmation and caption what pressing it does, or
  do it with data made for the video and remove it in `teardown`.
- **Never edit the app's shipped data or settings to fake a state** (a fake release, a changed
  constant). Find a record in the state needed with a probe, or make one the way a user would.
- **Passwords** are never printed, copied into a script or captioned.

### The local app (`app`)

- **Seats.** The local run allows **5 sessions at once**, and a browser closed without signing out
  keeps its session until it times out (measured on 11.15). The library pairs every sign-in with a
  sign-out and `run()` signs out even when a step fails, the run takes too long, or on Ctrl-C.
  Josh's own browser session counts too. If sign-in fails with every account, restart the app
  (`mendix_app` stop, then run; poll `status`). Never loop on sign-in, and never try accounts or
  passwords one after another to find one that works.
- **Password.** `MX_TEST_PASSWORD` when set, otherwise `.claude/state/test-account-password`
  (generated at setup, gitignored). Neither present: park the demo and tell Josh.
- **Accounts** are the Core 996 `OneAccountPerRole` seed: `<role>.1@example.invalid`. If they don't
  exist, the seed hasn't run on this database; that is Josh's step (Test Utilities page, as
  Administrator), or Claude runs it on camera in an Administrator demo. A project without that seed
  names its accounts in its own rules; ask Josh rather than guess.
- The local run can't show mail being sent, scheduled events or SSO; say so in a caption.
- **Running the app isn't allowed** (`allowRunApp` false): don't record; say so, and list the clicks
  for Josh to try instead.

### A deployed environment (`deployed`)

- **Where and how to sign in come from settings:** `screenDemo.deployed.url`, and the sign-in page's
  path and fields (`signInPath`, `usernameField`, `passwordField`, `signInButton`; defaults are the
  standard `login.html`). `signIn(username, caption, { password })` types the username visibly; the
  password comes from the caller or the env variable `screenDemo.deployed.passwordEnv` names
  (default `MX_DEV_PASSWORD`). Every sign-in is signed out again by `finish()`/`run()`.
- **Look, don't change.** Unless an account in `screenDemo.deployed.changeAccounts` (the project's
  own test accounts) is signed in, a deployed run is look only, in two layers:
  - **At the network.** The app's own requests that change data are refused before they leave the
    browser: a commit, a delete, and a call to a microflow whose name reads as a change
    (`ACT_Week_Save`, `OCH_Note_Save`). It doesn't matter what caused them (a click, typing into a
    field whose on-change action saves, a pick, a radio button, a double-click, even `d.page`). The step
    fails with `LOOK-ONLY` naming the request (`commit Module.Week`), and nothing is saved. Reads,
    sign-in and sign-out go ahead. A microflow called by operation id alone can't be read, so it goes ahead.
  - **On the control.** `click()` refuses a control whose caption or widget name reads as a change,
    and any control with no caption (an icon can't be told apart); `type()`, `pick()` and `radio()`
    refuse a widget whose name does; `ok()` refuses a box that asks a question. The words, with their
    -ed and -ing forms (Approved, Approving, Submitted, Copied): approve, submit, reject, decline,
    accept, save, delete, remove, export, import, upload, send, process, confirm, complete, post,
    publish, forgot, reset, register, sign up, new, create, add, update, apply, generate, run, execute,
    clock, yes, proceed, assign, unassign, archive, restore, deactivate, activate, lock, unlock, copy,
    duplicate, merge, move, pay, order, book, commit, rename, set, void, finalize, finalise, transfer,
    refund; and paid, sent, ran, approval, removal, submission, deletion, creation, rejection,
    cancellation. Close and Cancel only leave a screen, so they go ahead.

  Navigate with `go()` where a click is refused. `click()` takes a locator as well as a widget name,
  so `d.page` is never needed to click. Everyone else's data there is real.
- An "An error occurred" box is a finding: the library stops with `APP ERROR`; pull the environment's
  log (`check-logs`) and report it rather than recording around it.

## Steps

1. **The path.** For **proof**, from the plan's **Demo** line (Gate 2): the roles, the path, the one
   edge case. No Demo line: derive it from the requirements and say so in the report. **Start
   screens:** when the Demo line lists them (a flow that opens or returns to a page at its end),
   record the flow once from **each** listed screen, and let the captions name the start screen in plain words
   ("Closing it from the quote") and say where the person lands. A listed screen not recorded is
   named under NOT SHOWN with why. For a **demo** or **tutorial**, write the path as numbered steps
   first (one task, one role, ending on the result) and the title Josh would give it.
2. **Target up.** `app`: `mendix_app` `status`; if it isn't running, `run` and poll, and pass its
   `appUrl` as `MX_APP_URL` unless `localAppUrl` already matches. `deployed`: the environment runs
   the build that carries the change (`cloud-dev-proof` step 1).
3. **Probe, don't record.** One short script with `startDemo({ name, record: false })` that signs in,
   goes to each screen and calls `d.probe("<file>.png")`: it lists the widget names on the screen
   and its text, and saves a screenshot. Use it to find widget names and records in the state the
   path needs (and to see what test data would be on camera). It leaves no video. A probe is never
   a demo.
4. **Write the script** in `$CLAUDE_JOB_DIR/tmp/<name>.mjs` (or the session scratchpad when that isn't
   set; never in the checkout), with the **Write** tool (an apostrophe in a caption breaks a shell
   heredoc). The helpers and an example per kind are in `reference/writing-a-demo.md`. The import is
   a `file:///` URL of the installed plugin's `skills/screen-demo/scripts/demo-lib.mjs`: expand
   `${CLAUDE_PLUGIN_ROOT}` and write it with forward slashes. Never copy a path with a version number
   from an older script or brief: an old copy of the library misses later fixes.
5. **Run it** from the workspace root, so the library finds the workspace:
   `node "$CLAUDE_JOB_DIR/tmp/<name>.mjs"`, with a Bash timeout of 600000 (a run plus its checks can
   pass the default two minutes). Several videos run one after another, never in parallel. **The sign-in is cut off:** once saved, the video
   is cut so it opens where the first sign-in finished, on that sign-in's caption (and a demo's or
   tutorial's title card); which account signed in isn't shown. A later sign-in (switching people)
   stays in. `d.mark()` starts the video somewhere else; `startDemo({ cutSignIn: false })` keeps the
   sign-in. The video also ends where the steps ended, before the sign-out. A `NOT CUT` line means
   the cut failed and the uncut video was kept: say so in the report, or cut it by hand with
   `node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/trim.mjs" <video.webm> <start> [end]`.
6. **Read what it printed.** The first line is the video; then the subtitle file (`.vtt`), the
   chapters and the step list (`.md`, with a still per step) when steps were used, the `.mp4` for a
   demo or tutorial, `CONTACT <png>` (one still per caption, each labelled), and the checks:
   - `CHECK FAILED` — the video opens on the sign-in page or a blank screen: fix and record again.
   - `CHECK` — a stretch where nothing moves, over the kind's length, ending on a blank or sign-in
     screen, a demo or tutorial with no title: fix it unless there's a reason, and say the reason.
   - `ON SCREEN` — test-looking names or addresses seen (demo, tutorial): mask or hide them and
     record again.
   - `PAGE ERRORS`, `APP ERROR` — the app threw: a finding, not something to record around.
   Then **Read the contact sheet** and check each caption against its still: the caption is true,
   it doesn't cover what it describes, and the step it names is the one on screen. Re-record when
   it isn't.
7. **Open it** for Josh: `Start-Process "<path>.webm"` (a demo or tutorial: the `.mp4`).
8. **Report**, in the quiet-mode shape, and keep it for the gate that asked (Gate 5's SCREENS line,
   or `cloud-dev-proof`'s EVIDENCE.md). A direct request: the report is the answer.
   ```
   DEMO   <path> — <target> — <role> — <start screen, when the Demo line lists them> — <numbered list of what the video shows>
   NOT SHOWN  <what this target could not show, and why>
   ```

## Showing what matters

- The pointer glides to each thing clicked, typed into or picked, and marks the click. `hover(name)`
  (or `point`) moves it without clicking. `startDemo({ pointer: false })` turns it off.
- `highlight(name, "label")` outlines a widget (`{ spot: true }` dims the rest) until
  `highlight(false)`; `zoom(name, 1.6)` eases in on a small widget and back out. Use them for the
  change itself in a proof and for every important control in a tutorial.
- The caption moves to the top when the thing acted on is low on the screen (`captionPosition`
  forces it), and clears itself when the screen changes (a new page, a popup opening or closing),
  so it never outlives what it described. `caption(text, { pin: true })` keeps it.
- `say(text)` holds a caption for as long as it takes to read; `step(text)` numbers it ("Step 2"),
  takes a still when the step is done and adds it to the step list and the chapters.
- Size: proof records 1440x900; demos 1920x1080 with the app at 125 %, tutorials 1920x1080 at 150 %,
  so text stays readable when the video is shown small (`preset`, `zoom`). `device: "phone"` or
  `"tablet"` records the real narrow layout.

## Joining, before and after, other formats

- **One release video** from several recordings, with a card before each:
  `node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/reel.mjs" <spec.json>`, with its own spec
  (`{ "out", "title", "items": [{ "video", "title", "subtitle" }] }`) or a `deployment-summary` spec.
- **Before and after:** record the old screen (an environment still on the old build, or the
  local run before the change) and the new one, then
  `node ".../reel.mjs" --before <old> --after <new> --out <x.mp4> [--side]` (one after the other,
  or side by side under Before/After labels).
- **MP4 or GIF** of any recording: `node ".../export.mjs" <video.webm> mp4|gif`.

## Changes outside the page

A favicon or the tab's title has nothing to film in a headless browser, which has no frame.
`d.tab()` draws the browser tab over the page from the page's own icon and title, and keeps it up to
date across page loads (`d.tab(false)` removes it). Say so in a caption: "tab drawn on top: the
recording has no browser frame". Works on every target. A change to a small fixed part of the
screen (a badge, a top-bar dot) also gets a still of just that part (`d.shot(file, { target })`),
which shows it better than the whole-screen video.

## Troubleshooting

- **NO-PLAYWRIGHT**: Playwright or its Chromium isn't in the suite's folder; run the commands the
  message gives, once.
- **NOT FOUND: no visible "<name>"**: no visible widget of that name within the time limit (8 s;
  `startDemo({ timeout })` or `{ timeout }` on the step). Probe the screen for the right name, or
  pass `{ inModal: true }` for a popup's widget.
- **SIGN-IN FAILED** (app) with a "Sign in failed." message: wrong password, account not seeded, or
  5 sessions open. With no message right after a start, the runtime wasn't ready; the library
  retries once. (Deployed) wrong account or password, or the sign-in fields in settings don't match
  the environment's sign-in page.
- **LOOK-ONLY**: the step would change data in the deployed environment: the control reads as a
  change, or the app's save or delete request was refused at the network (the request is named). Use
  a change account, or don't show that step.
- **APP ERROR**: the app showed its error box or a server call failed. Report it (deployed: with the
  log); don't record around it.
- **TOO LONG**: the steps ran past `maxSeconds` (300); the browser still signed out and saved.
- **SIGN-OUT**: a sign-out didn't come back to the sign-in page; that seat may be held until the
  session times out.
- **Combo box won't open**: click `.widget-combobox-input-container`, not the input (`pick` does).
- **Multi-select menu stays open**: `pick` closes it (Escape, then the popup header or a blur).
- **Wide grids hide the last columns** at 1440px: `scrollSideways(grid)` before a caption talks
  about them.
- **Blank video**: the target was down or the URL was wrong; step 2.
- **OLD LIBRARY**: the script imports an older installed version's `demo-lib.mjs`; build the import from
  `${CLAUDE_PLUGIN_ROOT}` (step 4) and run it again.
- **A mask is REFUSED**: its replacement contains what it replaces (`"Example"` to `"Example Ltd"`), so it would grow
  every time the page redraws; pick a replacement that doesn't.
- **NOT CUT**: no ffmpeg could cut it (Playwright's: `npx playwright install ffmpeg` in the suite's
  Playwright folder); the uncut video is kept. `trim.mjs` cuts it by hand.
- **NO MP4** / **NO-FULL-FFMPEG**: the full ffmpeg couldn't be installed (no network or npm); the
  message gives the one-time install.
- **CHECKS NOT RUN**: the finished video couldn't be read back; make the contact sheet by hand
  (`contact.mjs <video> <out.png> 9`) and look.
