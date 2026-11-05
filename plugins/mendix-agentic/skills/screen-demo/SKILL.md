---
name: screen-demo
description: Record a short captioned video of a change working, in a hidden browser so nothing takes over Josh's screen; saved privately under Desktop\artifacts\recordings (or the project's screenDemo.dir) and opened for him. What it records is the project's screenDemo.target — the local run (default; recorded when Gate 5 closes, and its stills are Gate 6's look at the changed screens), the design mirror (recorded for Gate 3's hand-off), or cloud dev (recorded by cloud-dev-proof after a deploy, or when Josh asks for dev). Use at those points, or when Josh says "/screen-demo", "record a demo", "make a video of it working", "show me it working" as a video, "do the demo from dev".
---

# Screen demo — a captioned recording

A headless Playwright browser signs in, follows the path the plan agreed, and records a video with a
caption bar. Nothing appears on Josh's screen until the finished file opens.

## What it records

`screenDemo.target` in `.claude/mendix-project.json` (README → settings):

| Target | What | When it records |
|---|---|---|
| `app` (default) | the local run of the app | when Gate 5 closes, before Gate 6 |
| `mirror` | the design mirror's dev server, made to look like the app | at Gate 3's hand-off, beside the screenshots; Gate 5's recording is skipped with one line ("the Gate 3 video stands") |
| `dev` | cloud dev, `screenDemo.dev.url` | once dev runs the change: by `cloud-dev-proof` when `cloud.proofOnDev` is on, otherwise Gate 7 lists it as owed and it is recorded when Josh asks |

Whatever the setting, cloud dev is recorded when Josh asks for "dev" (or `cloud-dev-proof` runs) and
`screenDemo.dev.url` is set. **On a project set to `mirror`, the local app is recorded only after
asking Josh**; the library refuses it (`ASK-FIRST`) until the call passes `askedFirst: true`.

**Skipped**, with one line saying so, when nothing a user sees changed. A styling-only change that a
user sees is recorded. If a later gate fixes anything on a recorded screen, record that part again.

## Rules

- **Never production.** `app` only accepts this machine; `mirror` only this machine, and only this
  project's mirror; `dev` only the configured dev address (https, not the production address of
  `cloud.subdomain`, and never a custom domain).
- **Private.** Recordings live only under `<screenDemo.dir>\<project>\<ticket>\` (default
  `Desktop\artifacts\recordings`). Never attach, upload or post them; Gate 7 cites the local path only.
- **Captions tell the truth** in plain language (Gate 1 vocabulary: what the person sees and does, no
  page, flow, entity or widget names). Where the target can't show something, the caption says so and
  says what happens in the real app: the local run's limits below; the mirror's in
  `reference/mirror-limits.md`.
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

### The design mirror (`mirror`)

- **This project's mirror, proven.** The library asks the URL for the mirror's provenance and refuses
  anything that isn't a mirror (`NOT-THE-MIRROR`, for example the Mendix app on the same machine) or
  is another project's mirror (`WRONG-MIRROR`). The URL is `MIRROR_URL`, else
  `http://127.0.0.1:<screenDemo.mirrorPort>` (default 5173). When nothing answers there, it starts
  this project's mirror on that port and **stops it in `finish()`**. When something else holds the
  port, start yours on a free one (`npm run dev -- --port <port> --strictPort`, in the background,
  from the mirror folder) and pass `MIRROR_URL`; stop it afterwards.
- **Signed in through the address.** `go(path, caption, { user })` signs in as that mirror account,
  `{ role }` views as a role. No password, no session, nothing to give back. A `?user=` naming nobody,
  an unknown page or a page that fails to render **throws**; it is never recorded silently.
- **The mirror's own bar is hidden** so the video looks like the app (`chrome: true` keeps it).
- **Captions name what the mirror can't show** (`reference/mirror-limits.md`) and the report lists
  them under NOT SHOWN, with the mirror's `DIVERGENCES.md` ids where they apply.

### Cloud dev (`dev`)

- **Where and how to sign in come from settings:** `screenDemo.dev.url`, and the sign-in page's path
  and fields (`signInPath`, `usernameField`, `passwordField`, `signInButton`; defaults are the
  standard `login.html`). `signIn(username, caption, { password })` types the username visibly; the
  password comes from the caller or the env variable `screenDemo.dev.passwordEnv` names (default
  `MX_DEV_PASSWORD`). Every sign-in is signed out again by `finish()`/`run()`.
- **Look, don't change.** `click()` refuses, with `LOOK-ONLY`, a control whose caption or widget name
  reads like a change (Approve, Submit, Save, Delete, New, Cancel, Yes, Proceed, Export, Send, Forgot
  password, ...) and any control with no caption (an icon can't be told apart); `ok()` refuses a box
  that asks a question. Both go ahead for an account in `screenDemo.dev.changeAccounts` (the project's
  own test accounts). Navigate with `go()` where a click is refused. It is a seatbelt, not a sandbox:
  `type`, `pick`, `radio` and `dbl` aren't checked (a field's on-change action can save), and
  **`d.page` bypasses it: never click through it on dev**. Everyone else's data on dev is real.
- **Never production.** Only an `<app>-<environment>.mendixcloud.com` address is accepted, and never
  `<cloud.subdomain>.mendixcloud.com`; a custom domain is refused because it can't be told apart
  from production.
- Data comes from dev as it is: find the case first with a short probe script that records nothing
  worth keeping, then delete the probe's video.
- An "An error occurred" box is a finding: pull dev's log (`check-logs`) and report it rather than
  recording around it.

## Steps

1. **The path.** From the plan's **Demo** line (Gate 2): the roles, the path, the one edge case. No
   Demo line: derive it from the requirements and say so in the report.
2. **Target up.** `app`: `mendix_app` `status`; if it isn't running, `run` and poll, and pass its
   `appUrl` as `MX_APP_URL` unless `localAppUrl` already matches. `mirror`: nothing to do unless the
   port is taken (above). `dev`: dev runs the build that carries the change (`cloud-dev-proof` step 1).
3. **Write the script** in `$CLAUDE_JOB_DIR/tmp/<name>.mjs` (never in the checkout or the mirror),
   with the **Write** tool (an apostrophe in a caption breaks a shell heredoc). The helpers and an
   example per target are in `reference/writing-a-demo.md`. The import is a `file:///` URL of
   `${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/demo-lib.mjs`. One video per role, 30–90 seconds:
   the path, then the edge case.
4. **Run it** from the workspace root, so the library finds the workspace:
   `node "$CLAUDE_JOB_DIR/tmp/<name>.mjs"`. It prints the saved path and any page errors. Several
   videos run one after another, never in parallel.
5. **Check it.** One contact sheet per video:
   `node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/contact.mjs" <video.webm> "$CLAUDE_JOB_DIR/tmp/<name>.png" 9`
   and Read the PNG (`frames.mjs <video.webm> <outDir> [N]` for single stills). Re-record when a step
   missed, a caption covers what it describes, a caption isn't true, or a page error was printed.
6. **Open it** for Josh: `Start-Process "<path>.webm"`.
7. **Report**, in the quiet-mode shape, and keep it for the gate that asked (Gate 3's hand-off,
   Gate 6's SCREENS line, or `cloud-dev-proof`'s EVIDENCE.md):
   ```
   DEMO   <path> — <target> — <role> — <numbered list of what the video shows>
   NOT SHOWN  <what this target could not show, and why>
   ```

## Changes outside the page

A favicon or the tab's title has nothing to film in a headless browser, which has no frame.
`d.tab()` draws the browser tab over the page from the page's own icon and title, and keeps it up to
date across page loads (`d.tab(false)` removes it). Say so in a caption: "tab drawn on top: the
recording has no browser frame". Works on every target.

## Troubleshooting

- **SIGN-IN FAILED** (app) with a "Sign in failed." message: wrong password, account not seeded, or
  5 sessions open. With no message right after a start, the runtime wasn't ready; the library
  retries once. (Mirror) the `?user=` names nobody; the error lists who exists. (Dev) wrong account
  or password, or the sign-in fields in settings don't match dev's sign-in page.
- **NOT-THE-MIRROR / WRONG-MIRROR**: *The design mirror* above. Never "fix" it by pointing at the app.
- **BAD URL "… is not a mirrored page"**: the page name is wrong or not mirrored.
- **LOOK-ONLY**: the click would change data on dev. Use a change account, or don't show that step.
- **ASK-FIRST**: the project records the mirror; ask Josh before recording the real app.
- **Combo box won't open**: click `.widget-combobox-input-container`, not the input (`pick` does).
- **Multi-select menu stays open** and blocks the next click: `pick` clicks the popup header after
  Escape.
- **Wide grids hide the last columns** at 1440px: scroll the grid sideways before a caption talks
  about them (`reference/writing-a-demo.md`).
- **Blank video**: the target was down or the URL was wrong; step 2.
- MP4/GIF only if Josh asks (needs a full ffmpeg; Playwright's bundled one is VP8-only).
