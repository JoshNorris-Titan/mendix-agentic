---
name: screen-demo
description: Record a captioned video of a Mendix app in a hidden browser, so nothing takes over Josh's screen. Three kinds — proof that a ticket's change works (recorded during QA, or by cloud-dev-proof on a deployed environment; private), a feature demo for a client, product owner or sprint review, and a step-by-step how-to tutorial for the people who use the app (both shareable once Josh approves, with title and end cards, subtitles, a step list and an MP4 copy). Also joins videos into one release video, shows a change before and after, and looks at screens without recording. Use at those points, or when Josh says "/screen-demo", "record a demo", "make a video of it working", "show me it working" as a video, "do the demo from dev", "make a tutorial", "record a how-to", "walkthrough video", "onboarding video", "demo the new feature", "make a release video", "before and after video". Not for a single screenshot (browser tools). Production only when the project turns it on, and then look only.
---

# Screen demo — a captioned recording

A headless browser signs in, follows a path, and records a video with a caption bar, a drawn pointer
and click marks. Nothing appears on Josh's screen until the finished file opens.

## Which kind

Pass `kind` to `startDemo`. The kind decides where the path comes from, what the captions say, who
may see the video, and how long it should be.

| Kind | For | The path comes from | Length | Saved to |
|---|---|---|---|---|
| `proof` (default) | Josh: a ticket's change works | the plan's **Demo** line | 30–90 s | `Desktop\artifacts\recordings\<project>\<ticket>\` (private) |
| `demo` | a client, product owner or sprint review: what's new | Josh's request or the release notes: the outcome and why it helps | 60–120 s, one story | `Desktop\artifacts\demos\<project>\[<folder>]\` |
| `tutorial` | the people who use the app: how to do one task | the task the user is trying to do, start to result | about 45–60 s, **one task, one role** | `Desktop\artifacts\tutorials\<project>\[<folder>]\` |

- **proof** shows the path, then the one edge case; says what a target can't show (NOT SHOWN);
  is skipped, with one line saying so, when nothing a user sees changed.
- **demo** and **tutorial** need no ticket (`folder`, kebab-case, groups them: a release, a help
  page). They take `title` (a title card where the video starts) and `end` (an end card), and get an
  `.mp4` copy that plays in PowerPoint and Teams. They show only the happy path to a visible result:
  no edge cases, no "not in this demo", no developer words ("no error", "nothing is processed").
  A tutorial ends on the finished result, never on Cancel, a deletion or the sign-in page.
- A tutorial that needs a second role ("then HR approves it") says so in a caption and stops; the
  other role's part is its own tutorial.

## What it records

`screenDemo.target` in `.claude/mendix-project.json` (README → settings):

| Target | What | When it records |
|---|---|---|
| `app` (default) | the local run of the app, after the review | during QA (`qa-tester` step 3); needs the project to allow running the app (`allowRunApp`) |
| `deployed` | a deployed environment, `screenDemo.deployed.url` | once that environment runs the change: by `cloud-dev-proof` when `cloud.proofOnDev` is on, otherwise the Release Manager lists it as owed and it is recorded when Josh asks |

Whatever the setting, the deployed environment is recorded when Josh asks for "dev" (or
`cloud-dev-proof` runs) and `screenDemo.deployed.url` is set. Demos and tutorials usually look
better on a deployed environment (real-looking data) than on the local seed.

If a later fix changes anything on a recorded screen, record that part again.

**Playwright and its Chromium** live in one folder for every project:
`%LOCALAPPDATA%\mendix-agentic\playwright` (or the folder `MENDIX_PLAYWRIGHT_DIR` names). Missing,
every script stops with `NO-PLAYWRIGHT` and the commands that install them; run those once. A full
ffmpeg is installed into that folder the first time one is needed (`npm install ffmpeg-static@5`);
`MENDIX_FFMPEG` names another. The video is made from the browser's own frames and encoded by that
ffmpeg, which keeps small text sharp (`capture: "screencast"`, the default, or the project's
`screenDemo.capture`). `capture: "playwright"` uses Playwright's own recorder, which is blurrier and,
on a busy machine, puts the picture later than the subtitles: it slips in steps where the page changes
(the sign-in, the title card), 0.28 to 0.52 s after the title card with three test runs going; it is
also the fallback when the browser's frames can't be had (a `CAPTURE` line says so).

## Rules

- **Production only when the project says so.** `app` only accepts this machine. `deployed` only
  accepts the configured address (https, no user name or password in it; only its origin is used).
  Without `screenDemo.deployed.production: true` that address must be a non-production Mendix Cloud
  address: `<cloud.subdomain>-<environment>.mendixcloud.com` (needs `cloud.subdomain`) or
  `<app>-sandbox.mxapps.io`, with no production word (prod, production, prd, live) in the
  environment's part, the address or `screenDemo.deployed.environment`. A custom domain is refused.
  With `production: true` the address is production: **always look only**, even for a change
  account, and the only place the name checks run.
- **Names and personal data are checked on production only.** The local app, dev and test hold test
  data: nothing there is flagged, and test names in those videos are fine. On production,
  `screenDemo.mustNotAppear` (plain texts or `/pattern/`) stops the run with `MUST NOT APPEAR` when one
  shows, and no MP4 is made; a demo or tutorial there also lists test-looking names and addresses
  under `ON SCREEN`. To dress a demo or tutorial anywhere, `screenDemo.hide` hides clutter (a chat
  bubble, a release banner, a feedback tab) and `screenDemo.mask` swaps a name for a believable one
  (or `startDemo({ hide, mask })`). A proof shows the app as it is: it is never masked.
- **Nothing makes a video longer.** A caption is held for its reading time, 6 s at most; one that
  needs longer gets a `CHECK` line telling you to shorten it. Don't pad with `wait()` or a long
  `hold`. The MP4 takes still stretches out (`SPED UP`); the checks never add time.
- **Who sees it.** Proof recordings live only under `Desktop\artifacts\recordings\<project>\<ticket>\`.
  Never attach, upload or post them; the Release Manager cites the local path only. Demos and tutorials are made
  to be shared, **by Josh, once he has watched them**: Claude never uploads, attaches or posts one.
- **Captions tell the truth** in plain language (the Project Manager's words: what the person sees and does, no
  page, flow, entity or widget names). Where the target can't show something, the caption says so and
  says what happens in the real app.
- **Nothing real happens in a tutorial or demo.** No email sent, no file exported or uploaded for
  real, no record left half-made. Stop at the confirmation and caption what pressing it does, or
  do it with data made for the video and remove it in `teardown`.
- **Never edit the app's shipped data or settings to fake a state** (a fake release, a changed
  constant). Find a record in the state needed with a probe, or make one the way a user would.
- **Passwords** are never printed, captioned, copied into a script or asked for in chat.

### The local app (`app`)

- **Seats.** The local run allows **5 sessions at once**, and a browser closed without signing out
  keeps its session until it times out. The library pairs every sign-in with a sign-out and `run()`
  signs out even when a step fails, the run takes too long, or on Ctrl-C. Josh's own browser
  session counts too. If sign-in fails with every account, restart the app (`mendix_app` stop, then
  run; poll `status`). Never loop on sign-in, and never try accounts or passwords one after another.
- **Password.** `MX_TEST_PASSWORD` when set, otherwise `.claude/state/test-account-password`
  (generated at setup, gitignored). Neither present (`NO-PASSWORD`): park the demo and tell Josh.
- **Accounts** are the Core 996 `OneAccountPerRole` seed: `<role>.1@example.invalid`. If they don't
  exist, the seed hasn't run on this database; that is Josh's step (Test Utilities page, as
  Administrator), or Claude runs it on camera in an Administrator demo. A project without that seed
  names its accounts in its own rules; ask Josh rather than guess.
- The local run can't show mail being sent, scheduled events or SSO; say so in a caption.
- Saving here is fine: it is test data.
- **Running the app isn't allowed** (`allowRunApp` false): don't record; say so, and list the clicks
  for Josh to try instead.

### A deployed environment (`deployed`)

- **Where and how to sign in come from settings:** `screenDemo.deployed.url`, and the sign-in page's
  path and fields (`signInPath`, `usernameField`, `passwordField`, `signInButton`; defaults are the
  standard `login.html`). `signIn(username, caption)` types the username visibly; the password comes
  from the env variable `screenDemo.deployed.passwordEnv` names (default `MX_DEV_PASSWORD`). Not set:
  `NO-PASSWORD`; `reference/writing-a-demo.md` says what to do. Every sign-in is signed out again.
- **Look, don't change.** Unless an account in `screenDemo.deployed.changeAccounts` is signed in
  (never on production), a deployed run is look only, in two layers:
  - **At the network.** A commit, a delete or an offline sync carrying changes is refused before it
    leaves the browser, whatever caused it, and the step fails with `LOOK-ONLY` naming the request.
    Reads, sign-in and sign-out go ahead. Mendix 10 and 11 call microflows by an id with no name, so
    an unnamed microflow call goes ahead only while a step is acting or within 5 s after; one that
    no step started, or that typing started, is refused. **The limit:** a microflow that an allowed step starts can still
    save on the server, where the browser can't see it. The word check on the control below is
    what guards that, so it matters.
  - **On the control.** `click()` refuses a control whose caption or widget name reads as a change,
    and any control with no caption; `type()`, `pick()` and `radio()` refuse a widget whose name
    does; `ok()` refuses a box that asks a question. The full word list is in
    `reference/writing-a-demo.md`, *Look only*. A bare Close or Cancel goes ahead; "Close ticket" or "Cancel order" does not.

  So on a deployed environment, show a save with `hover()` or `highlight()` on the button and a
  caption saying what pressing it does. Navigate with `go()` where a click is refused.
- An "An error occurred" box is a finding: the library stops with `APP ERROR`; pull the environment's
  log (`check-logs`) and report it rather than recording around it.

## Steps

1. **The path.** For **proof**, from the plan's **Demo** line: the roles, the path, the one
   edge case. No Demo line: derive it from the requirements and say so in the report. **Start
   screens:** when the Demo line lists them (a flow that opens or returns to a page at its end),
   record the flow once from **each** listed screen, and let the captions name the start screen in plain words
   ("Closing it from the quote") and say where the person lands. A listed screen not recorded is
   named under NOT SHOWN with why. For a **demo** or **tutorial**, write the path as numbered steps
   first (one task, one role, ending on the result) and the title Josh would give it. Check it fits
   the kind's length with the time-cost table in `reference/writing-a-demo.md` (a 60 s tutorial
   holds about 8 steps). A **before and after** needs its "before" recorded before the change is
   built: the recipe is in `reference/writing-a-demo.md`.
2. **Target up.** `app`: `mendix_app` `status`; if it isn't running, `run` and poll, and pass its
   `appUrl` as `MX_APP_URL` unless `localAppUrl` already matches. `deployed`: the environment runs
   the build that carries the change (`cloud-dev-proof` step 1).
3. **Probe, don't record.** One short script with `startDemo({ name, record: false })` that signs in,
   goes to each screen and calls `d.probe("<file>.png")`: it lists the widget names on the screen
   and its text, and saves a screenshot. Use it to find widget names and records in the state the
   path needs. It leaves no video. A probe is never a demo. More in `reference/writing-a-demo.md`.
4. **Write the script** in `$CLAUDE_JOB_DIR/tmp/<name>.mjs` (or the session scratchpad when that isn't
   set; never in the checkout), with the **Write** tool (an apostrophe in a caption breaks a shell
   heredoc). Start from an example in `reference/writing-a-demo.md`. Its first line is the import:
   put this session's `${CLAUDE_PLUGIN_ROOT}`, expanded and with forward slashes, where the example
   says `PLUGIN_ROOT`. That path has a version number in it, which is right. Never copy the import
   from an older script: its version is old, and an old copy of the library misses later fixes.
5. **Run it** from the workspace root, so the library finds the workspace:
   `node "$CLAUDE_JOB_DIR/tmp/<name>.mjs"`, with a Bash timeout of 600000 (a run plus its checks can
   pass the default two minutes). Several videos run one after another, never in parallel. **The sign-in is cut off:** the video
   opens where the first sign-in finished, on that sign-in's caption (and a demo's or tutorial's
   title card); which account signed in isn't shown. A later sign-in (switching people) stays in.
   `d.mark()` starts the video somewhere else; `startDemo({ cutSignIn: false })` keeps the sign-in,
   and the title card then shows after it. The video ends where the steps ended, before the
   sign-out. A re-run with the same `name` replaces the last one.
6. **Read what it printed.** The first line is the video (`.webm`); then the subtitle file (`.vtt`),
   the chapters (`.chapters.vtt`) and the step list (`.md`, with a still per step) when steps were
   used, and for a demo or tutorial the `.mp4` (subtitles and chapters inside it) and its poster
   (`.poster.jpg`). Then `CONTACT <png>`: with four or more captions, one still per caption (the
   first 12), each labelled with its caption; with fewer, 9 stills spread over the video. Then the
   checks:
   - `CHECK FAILED` — the video opens on the sign-in page or a blank screen, or a stretch of more
     than 6 s has actions and no caption: fix and record again.
   - `CHECK` — nothing moves for 8 s, over the kind's length, ends on a blank or sign-in screen, a
     demo or tutorial with no title, or a caption too long to read in 6 s: fix it unless there's a
     reason, and say the reason.
   - `ON SCREEN`, `MUST NOT APPEAR` — production only: mask, hide or leave that screen out.
   - `SPED UP` — how much still screen the MP4 left out (`startDemo({ speedUp: false })` keeps it).
   - `PAGE ERRORS`, `APP ERROR` — the app threw: a finding, not something to record around.
   - Anything else: *Troubleshooting* below.
   Then **Read the contact sheet** and check each caption against its still: the caption is true,
   it doesn't cover what it describes, and the step it names is the one on screen. Re-record when
   it isn't.
7. **Open it** for Josh: `Start-Process "<path>.webm"` (a demo or tutorial: the `.mp4`).
8. **Report**, in the quiet-mode shape, and keep it for the role that asked (QA's SCREENS line,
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
  forces it), and clears itself when the screen changes, so it never outlives what it described.
  `caption(text, { pin: true })` keeps it.
- `say(text)` holds a caption for its reading time; `step(text)` numbers it ("Step 2"), takes a
  still when the step is done and adds it to the step list and the chapters.
- Size: proof records 1440x900; demos 1920x1080 with the app at 125 %, tutorials 1920x1080 at 150 %,
  so text stays readable when the video is shown small (`preset`, `zoom`). `device: "phone"` or
  `"tablet"` records the real narrow layout.

## Joining, before and after, other formats

Each prints the file, `CONTACT <png>` (a contact sheet in `.checks` beside it) and its check lines
(`CHECKS OK`, or what is wrong). Read the contact sheet.

- **One release video** from several recordings, with a card before each:
  `node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/reel.mjs" <spec.json>`, with its own spec
  (`{ "out", "title", "items": [{ "video", "title", "subtitle" }] }`) or a `deployment-summary` spec.
- **Before and after:** `node ".../reel.mjs" --before <old> --after <new> --out <x.mp4> [--side]`
  (one after the other with a card before each, or side by side under Before and After labels).
  The recipe, including when to record the "before", is in `reference/writing-a-demo.md`.
- **MP4 or GIF** of any recording: `node ".../export.mjs" <video.webm> mp4|gif [out]`. The MP4
  carries the subtitles and chapters found beside the video and gets a poster; `--speed-up` also
  takes still stretches out (off by default, so the copy keeps its running time). The GIF plays once
  (`--loop` repeats it) and is kept under 8 MB by making it smaller (`--max-mb` changes the cap).

## Changes outside the page

A favicon or the tab's title has nothing to film in a headless browser, which has no frame.
`d.tab()` draws the browser tab over the page from the page's own icon and title, and keeps it up to
date across page loads (`d.tab(false)` removes it). Say so in a caption: "tab drawn on top: the
recording has no browser frame". A change to a small fixed part of the screen (a badge, a top-bar
dot) also gets a still of just that part (`d.shot(file, { target })`).

## Troubleshooting

- **NO-PLAYWRIGHT**: Playwright or its Chromium isn't in the suite's folder; run the commands the
  message gives, once.
- **NOT FOUND: no visible "<name>"**: no visible widget of that name within 8 s (`startDemo({ timeout })`
  or `{ timeout }` on the step). Probe the screen for the right name, or pass `{ inModal: true }`.
- **NO-PASSWORD**: see *The local app*, or `reference/writing-a-demo.md` for a deployed environment.
  Never ask for the password in chat.
- **SIGN-IN FAILED** (app) with a "Sign in failed." message: wrong password, account not seeded, or
  5 sessions open. With no message right after a start, the runtime wasn't ready; the library
  retries once. (Deployed) wrong account or password, or the sign-in fields in settings don't match
  the environment's sign-in page.
- **LOOK-ONLY**: the step would change data on a deployed environment: the control reads as a change,
  the box asks a question, or a request was refused at the network (named: a save, a delete, or a
  microflow call no step started, such as a timer's). Show it with `hover()` and a caption, use a change account (not on production),
  or leave the step out.
- **MUST NOT APPEAR** (production): a `screenDemo.mustNotAppear` entry was on screen; the run stopped
  and no MP4 was made. Mask or hide it, or leave that screen out.
- **APP ERROR**: the app showed its error box or a server call failed. Report it (deployed: with the
  log); don't record around it.
- **TOO LONG**: the steps ran past `maxSeconds` (300); the browser still signed out and saved.
- **SIGN-OUT**: a sign-out didn't come back to the sign-in page; that seat may be held until the
  session times out.
- **CAPTURE**: the browser's frames couldn't be had, so Playwright's recorder made this video (less
  sharp). **NO VIDEO**: nothing was drawn, or the frames couldn't be encoded (they are kept in the
  `raw-<name>\frames` folder); run again with `startDemo({ capture: "playwright" })`.
- **DRIFT** (Playwright's recorder only): the end card is more than 0.1 s off where the start's
  timing puts it, so the subtitles drift from the picture towards the end. The video is unchanged.
  Record again with the screencast capture (the default: drop `capture: "playwright"` from
  `startDemo`, from the project's `screenDemo.capture`, or both, whichever the line names; after the
  fallback, once the screencast starts again), or on a quieter machine. It says nothing when the
  start's lag wasn't measured (only the fixed guess) or the end card wasn't found. The two ends are
  timed differently, so it can come at about 0.05 s of drift you can see.
- **NOT REPLACED**: the last video of that name is open in a player; this one was saved beside it
  under the name the line gives. Close the player.
- **HIDE SKIPPED**: a `hide` entry isn't a valid CSS selector; the others still apply. Fix it.
- **NOT CUT**: no ffmpeg could cut it; the uncut video is kept. Cut it by hand:
  `node ".../trim.mjs" <video.webm|.mp4> <start> [end]`. **PAST-THE-END**, **BAD-RANGE**: a start or
  end outside the video; **CUT REFUSED**: the cut came out the wrong length or format. Each leaves
  the video as it was.
- **NO MP4**: the sign-in couldn't be cut out, a `mustNotAppear` name showed on production, or no
  full ffmpeg (no network or npm; the message gives the one-time install). No copy to share was made.
- **GIF-TOO-BIG**: even the smallest GIF is over the cap; trim the video or send the MP4.
- **CHECKS NOT RUN**: the finished video couldn't be read back; make the contact sheet by hand
  (`contact.mjs <video> <out.png> 9`) and look.
- **OLD LIBRARY**: the script imports an older installed version's `demo-lib.mjs`; build the import
  from this session's `${CLAUDE_PLUGIN_ROOT}` (step 4) and run it again.
- **A mask is REFUSED**: its replacement contains what it replaces (`"Example"` to `"Example Ltd"`);
  pick a replacement that doesn't.
- **Combo box won't open**: click `.widget-combobox-input-container`, not the input (`pick` does).
- **Wide grids hide the last columns** at 1440px: `scrollSideways(grid)` before a caption talks
  about them.
- **Blank video**: the target was down or the URL was wrong; step 2.
