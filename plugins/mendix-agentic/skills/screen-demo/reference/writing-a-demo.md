# Writing a demo script

## The import

Every script starts with this line:

```js
import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";
```

`PLUGIN_ROOT` stands for this session's `${CLAUDE_PLUGIN_ROOT}`: expand it, turn its backslashes into
forward slashes, and put it after `file:///` (the ESM loader refuses a plain Windows path). For
example `file:///C:/Users/<you>/.claude/plugins/cache/mendix-agentic/mendix-agentic/<version>/skills/...`.
The version number in that path is right: it is the version this session runs. What is wrong is a path
copied from an older script or brief, because an old copy of the library misses later fixes (the run
then prints `OLD LIBRARY`). The examples below run as written once `PLUGIN_ROOT` is replaced
(`test/screen-demo-docs.test.mjs` checks each one).

## startDemo

`startDemo({ name, kind?, ticket?, folder?, target?, base?, title?, subtitle?, end?, ... })`. `name` is the file
name (kebab-case). The rest:

| Option | Default | What it does |
|---|---|---|
| `kind` | `"proof"` | `"proof"`, `"demo"` or `"tutorial"` (SKILL.md, *Which kind*) |
| `ticket` | — | required for proof (its folder); a demo's or tutorial's folder when `folder` isn't given |
| `folder` | — | demo / tutorial: a kebab-case subfolder (`"release-4-2"`, `"help-page"`) |
| `target`, `base` | the project's `screenDemo.target` | `"app"` or `"deployed"`; `base` overrides the URL (deployed: must equal the setting) |
| `title`, `subtitle` | — | demo / tutorial: the title card where the video starts |
| `end` | — | demo / tutorial: the end card, `"text"` or `{ title, subtitle }` |
| `preset` | by kind | `"standard"` (1440x900), `"hd"` (1920x1080, app at 125 %), `"tutorial"` (1920x1080, 150 %) |
| `width`, `height`, `zoom` | the preset's | override the size and the page zoom |
| `device` | — | `"phone"` or `"tablet"`: the real narrow layout |
| `pointer` | `true` | the drawn pointer and click marks |
| `captionPosition` | `"auto"` | `"top"` or `"bottom"` to fix it |
| `hide`, `mask` | the project's `screenDemo.hide` / `.mask` | more selectors to hide, more text to swap (`{ "manual_pm": "Alex Morgan", "/E2E \\w+/": "Northwind" }`); masks apply to a demo or tutorial only |
| `setup`, `teardown` | — | `async (s) => {...}`: steps in their own browser with no video, before and after (make and remove demo data) |
| `record` | `true` | `false`: look only (probes, screenshots); no video |
| `cutSignIn` | `true` | `false` keeps the sign-in at the start, and the title card shows after it (see `mark()`) |
| `capture` | the project's `screenDemo.capture`, else `"screencast"` | `"screencast"`: the browser's own frames, encoded sharp by the suite; `"playwright"`: Playwright's recorder (blurrier, and on a busy machine its picture slips later than the subtitles where the page changes, by up to about half a second; the fallback) |
| `speedUp` | `true` | the MP4 takes still stretches out (`SPED UP`); `false` keeps the running time |
| `mp4` | demo / tutorial | make the `.mp4` copy |
| `timeout` | `8000` | how long a step waits for its widget, in ms |
| `maxSeconds` | `300` | the whole run's limit (`TOO LONG`) |
| `slowMo` | 150 (tutorial 200) | ms between browser actions |

## The helpers (`startDemo` returns these)

Every helper that takes a widget `name` (`.mx-name-<name>`) acts on the first **visible** match; pass
`{ nth }` for another, `{ inModal: true }` for one inside the top popup, or a Playwright locator instead
of the name.

| Helper | What it does |
|---|---|
| `signIn(role, caption?, { email }?)` | **App.** Signs out first if needed, signs in as `<role>.1@example.invalid`, settles, captions. Throws `SIGN-IN FAILED` rather than carry on signed out. |
| `signIn(username, caption?, { password }?)` | **Deployed.** Signs in on the environment's own sign-in page (fields from `screenDemo.deployed`), typing the username visibly. The password comes from the env variable (below); pass `{ password: process.env.X }` only for a second account with its own variable. |
| `signOut()` | Back to the sign-in page; gives the session back. |
| `go(path, caption?)` | Full page load of a path (with or without the leading slash). |
| `caption(text, { pin }?)` | Shows or replaces the caption; `""` hides it. Clears itself when the screen changes unless pinned. |
| `say(text, { hold }?)` | Caption, held for its reading time (0.6 s plus 0.4 s a word; at least 2.5 s, at most 6 s). |
| `step(text, { hold }?)` | A numbered step: "Step n" badge, held to read, a still when it's done, a line in the step list and the chapters. |
| `chapter(title, subtitle?)` | A chapter card for 2.5 s, and a chapter. |
| `card(title, subtitle?, { seconds })` | Any full-screen card. |
| `click(name, { inModal, nth, pause, timeout }?)` | Pointer, click, then waits for the app (server calls and progress bar). **Deployed:** look only (below). |
| `hover(name)` / `point(name)` | Moves the pointer onto it without clicking, and holds. |
| `highlight(name, label?, { spot, hold }?)` / `highlight(false)` | Outlines it (and with `spot`, dims the rest) until cleared. The label is in the subtitles too. |
| `zoom(name, factor = 1.6, { hold }?)` | Eases in on it, holds, eases back. Never further than keeps it on screen. |
| `type(name, text, { inModal, commit = true }?)` | Types visibly, then Tab so Mendix takes the value. |
| `pick(name, text?, { inModal = true, exact }?)` | Combo box option by part of its text, `{ exact: true }` for the whole text, or a RegExp; first when omitted. Closes the menu. |
| `pickNth(name, indexes, { inModal = true })` | The nth options (0-based) of a multi-select Combo box. |
| `radio(name, text, { inModal = true })` | A Radio buttons option by its caption. |
| `filter(name, text)` / `clearFilter(name)` | A Data grid 2 header filter. |
| `sortBy(header, { grid }?)` | Clicks a column header by its caption. |
| `statusFilter(name, text)` | A drop-down filter's `[role=option]`. |
| `row(grid, text)` | A Data grid 2 row by its text (a locator). |
| `dbl(row)` | Double-clicks a row (opens its popup). |
| `scrollSideways(name, "right" \| "left")` | Scrolls a wide grid so its last columns show. |
| `ok(text = "OK")` | Clicks the open message box's OK (exact text); returns `false` at once when none is open. |
| `tab(on = true)` | Draws the browser tab (icon and title) over the page. |
| `probe(file?)` | `{ url, title, widgets, text }` of the current screen; a screenshot when `file` is given. |
| `shot(file, { target, region, fullPage }?)` | A still of the page, one widget, or a region. |
| `settle(ms?)` / `wait(ms)` | Wait for the app / hold. `settle` stops with `APP ERROR` when the app shows its error box or a server call fails. |
| `mark()` | The saved video starts here (and a title card shows). Without it, it starts where the first sign-in finished. |
| `finish()` | Signs out, saves, cuts, writes the subtitle, chapter and step files, checks, makes the MP4. Returns the lines to report. Safe to call twice. |
| `run(body)` | `setup`, the steps, then always `finish()`, then `teardown`; throws `STEP FAILED` with the partial video. Signs out on Ctrl-C and past `maxSeconds`. |
| `page`, `modal()`, `base`, `outDir`, `kind`, `frame`, `target`, `production`, `clock()` | Raw Playwright page, the top popup, the app URL, the folder, the kind, the size, the target, whether it is production, seconds since the start. |

## How long each action takes

The checks hold a video to its kind's length (proof 90 s, demo 120 s, tutorial 60 s), measured on the
`.webm`. Plan the steps against this table rather than finding the limit by trial. The times are what
the library waits at the default `slowMo`; a slow server adds to anything that waits for the app.

| Action | About |
|---|---|
| Title card, end card | 3 s each |
| `chapter()` | 3 s |
| `say()`, `step()` | 0.6 s plus 0.4 s a word: 2.5 s for up to 4 words, 4.6 s for 10, 6 s (the most) for 14 or more |
| `click()` | 2 s (the pointer 0.65 s, the click, then the app settles: 1 s plus server time) |
| `type()` | 1.5 s plus 0.06 s a character |
| `pick()` | 2.5 s |
| `radio()`, `filter()`, `dbl()` | 1.5 to 2 s plus server time |
| `sortBy()`, `statusFilter()` | 2.5 to 3 s |
| `hover()` | 1.8 s (0.55 s pointer, 1.2 s hold) |
| `highlight()` | 0.5 s, plus its `hold` |
| `zoom()` | 4 s (0.7 s in, 2.5 s hold, 0.8 s out) |
| `go()` | the page load plus 1.4 s |
| A later `signIn()` (switching people) | 5 to 8 s; the first one is cut off and costs nothing |

A tutorial step is usually a `step()` caption (about 3.5 s) and one or two actions (about 2 to 4 s),
so a 60 s tutorial holds about 8 steps after its two cards. A step that needs a 14-word caption is two
steps. The MP4 can come out shorter (`SPED UP`), never longer.

## Probing

A probe looks at a screen and leaves no video. Write one before every recording.

- `startDemo({ name: "probe-<screen>", record: false, ... })` with the same `target` as the recording,
  then sign in and go where the video will go. `d.probe(file)` returns `{ url, title, widgets, text }`:
  `widgets` are the `mx-name-` names visible right now, `text` is the first 4000 characters of the
  screen's text. Print it with `JSON.stringify(..., null, 1)` and save the screenshot to the
  scratchpad, then Read the screenshot.
- Probe **every screen and popup** the path passes through, in the state the path needs: open the
  popup, pick the filter, then probe. A popup's widgets need `{ inModal: true }` in the script.
- Choose stable names. A widget Mendix named itself (`actionButton3`, `textBox2`) can change when the
  page is edited; prefer a name someone gave it. Two widgets with one name: use `{ nth }`.
- Find the **records** the path needs here (a week in the right state, a quote waiting for a
  manager), by their text, and use that text with `row()`. Never change shipped data to make one.
- Text past 4000 characters is cut: filter the grid, or `probe()` a popup, to see the part you need.
- On a deployed environment a probe is look only too: a click that reads as a change is refused, so
  reach a screen with `go()`. On production the name checks run in a probe as well.
- A probe that fails `NOT FOUND` on the screen it is probing has the wrong screen: check `url`.

## Look only

On a deployed environment, unless the signed-in account is in `screenDemo.deployed.changeAccounts`, and
always on production:

- At the network, the app's requests to the server are sorted like this. A refusal fails the step
  with `LOOK-ONLY` naming the request.
  - A commit, a delete, and an offline sync (`synchronize_objects`) carrying changes or deletes:
    always refused.
  - A data source's read (a `runtimeOperation` with `options`): always goes ahead.
  - A microflow call. Mendix 10 and 11 send it as a `runtimeOperation` with an operation id and no
    name (it carries `validationGuids` or `asyncid`), so it can't be read. It goes ahead only while a
    step is acting on the page (a click, a pick, a radio button, a filter, `go()`, the sign-in's
    page load and the other actions), or within 5 s after that step ends. Typing never licenses
    one: an on-change microflow behind a text box is usually a save, so one sent while typing is
    refused. Any other is refused: `runtimeOperation <id> (a microflow call no step started)`.
  - A microflow call that does carry a name is refused when the name reads as a change
    (`ACT_Week_Save`).
- **What this can't stop.** A microflow that an allowed step starts can still save on the server,
  and the browser can't see that. The word check on the control (next point) is what guards it. So
  a control whose caption doesn't say what it does (a vague "Done" or "Next"; an icon with no
  caption is refused already) is the risk: on a deployed environment, point at it rather than press it.
- `click()` and `dbl()` refuse a control whose caption, label, title or widget name reads as a change,
  and any control with no caption at all (an icon can't be told apart). `type()`, `pick()`,
  `pickNth()` and `radio()` refuse a widget whose name reads as a change. `ok()` refuses a box with
  more than one button: it is asking a question.
- A bare Close or Cancel only leaves a screen, so it goes ahead. Close or Cancel followed by a thing ("Close ticket", `btnCancelOrder`) is a change and is refused.

A caption or name reads as a change when it holds one of these words, in any case, as a whole word,
with its -ed and -ing forms (Approved, Approving; Submitted, Submitting; Copied, Copies):

approve, submit, reject, decline, accept, save, delete, remove, export, import, upload, send, process,
confirm, complete, post, publish, forgot, reset, register, sign up, new, create, add, update, apply,
generate, run, execute, clock, yes, proceed, assign, unassign, archive, restore, deactivate, activate,
lock, unlock, copy, duplicate, merge, move, pay, order, book, commit, rename, set, void, finalize,
finalise, transfer, refund.

And these forms the rule doesn't make: paid, sent, ran, approval, removal, submission, deletion,
creation, rejection, cancellation.

A widget name is read as words: `btnApproveWeek` is "btn approve week", `ACT_Week_Save` is "act week
save". So to show a save on a deployed environment, point at the button and say what it does:

```js
import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";
const d = await startDemo({ ticket: "tt-741", name: "consultant-submit-button-dev", target: "deployed" });
console.log(await d.run(async () => {
  await d.signIn("manual_consultant", "A week ready to send");
  await d.highlight("btnSubmit", "Submit", { hold: 800 });
  await d.say("Pressing Submit sends the week to the approver");
  await d.highlight(false);
}));
```

## Signing in on a deployed environment

The password comes from the env variable `screenDemo.deployed.passwordEnv` names (default
`MX_DEV_PASSWORD`). `NO-PASSWORD` means it isn't set in this session. Then:

1. Don't ask for the password in chat, and don't write it into a script or a file.
2. Tell Josh the variable's name and ask him to set it himself, as a Windows user variable (Settings,
   "Edit environment variables for your account"), and to restart Claude Code: a session only sees
   variables that were set before it started.
3. Park the recording until he has. A local-app recording, if the change is there too, needs no
   deployed password.

The local app's password is `MX_TEST_PASSWORD` or `.claude/state/test-account-password` (SKILL.md,
*The local app*).

## A proof (the default)

On the local app; saving is fine there, it is test data. Widget names here are illustrative; probe the
real ones.

```js
import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";
const d = await startDemo({ ticket: "orx-12", name: "administrator-new-account" });
console.log(await d.run(async () => {
  await d.signIn("Administrator", "Signed in as an administrator");
  await d.click("navMenu-1");
  await d.say("Accounts: everyone who can sign in");
  await d.click("btnNewAccount");
  await d.type("txtEmail", "new.person@example.invalid", { inModal: true });
  await d.highlight("cbRoles", "Only the roles this administrator may hand out", { inModal: true });
  await d.pick("cbRoles", "RoleA");
  await d.highlight(false);
  await d.click("btnSave", { inModal: true });
  await d.say("Saved. The new person gets their first password from the administrator; no email is sent.");
}));
```

## A tutorial

One task, one role, from the start to the result. Steps, not paragraphs. On the local app, so the
week can really be submitted. On a deployed environment the last step would point at Submit and say
what it does instead (*Look only*).

```js
import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";
const d = await startDemo({
  kind: "tutorial", folder: "help-page", name: "consultant-submit-a-week",
  title: "How to submit your week", subtitle: "For consultants", end: "Your week is with your approver",
  mask: { "Consultant 1": "Jordan Smith" },
});
console.log(await d.run(async () => {
  await d.signIn("Consultant", "Your timesheets");
  await d.step("Open the week you worked");
  await d.click(d.row("dgWeeks", "Mar 2"));
  await d.step("Enter your hours for each day");
  await d.type("txtMonday", "8");
  await d.type("txtTuesday", "7.5");
  await d.step("Press Submit");
  await d.highlight("btnSubmit", "Submit", { hold: 800 });
  await d.click("btnSubmit");
  await d.highlight(false);
  await d.say("Sent: the week now shows Waiting for approval");
}));
```

## A feature demo

On a deployed environment: it points at the new button rather than pressing it.

```js
import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";
const d = await startDemo({
  kind: "demo", target: "deployed", folder: "release-4-2", name: "approve-from-the-list",
  title: "Approve a quote without opening it", subtitle: "New in release 4.2", end: "Available now on Acceptance",
});
console.log(await d.run(async () => {
  await d.signIn("manual_manager", "Quotes waiting for a manager");
  await d.zoom("dgQuotes", 1.3, { hold: 1500 });
  await d.say("Each waiting quote now has its own Approve button");
  await d.hover("btnApproveRow");
  await d.say("One press approves it, and the next quote moves up");
}));
```

## Making and removing demo data

On the local app. `setup` and `teardown` run in their own browser with no video. On a deployed
environment they need a `changeAccounts` account (never on production).

```js
import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";
const d = await startDemo({
  kind: "tutorial", name: "hr-close-the-month", title: "How to close the month",
  setup: async (s) => { await s.signIn("Administrator"); await s.go("p/test-utilities"); await s.click("btnSeedMonth"); },
  teardown: async (s) => { await s.signIn("Administrator"); await s.go("p/test-utilities"); await s.click("btnClearMonth"); },
});
console.log(await d.run(async () => {
  await d.signIn("HR", "The month, ready to close");
  await d.step("Check every week is approved");
  await d.zoom("dgWeeks", 1.3);
}));
```

## In a deployed environment, with the browser tab drawn

```js
import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";
const d = await startDemo({ ticket: "tt-730", name: "browser-tab-icon-and-title-dev", target: "deployed" });
console.log(await d.run(async () => {
  await d.signIn("manual_consultant", "Signed in as a consultant");
  await d.tab();
  await d.say("The tab shows the app's icon and the page's name (tab drawn on top: no browser frame)", { pin: true });
  await d.go("p/reports");
  await d.say("Each screen names itself in the tab, so several open tabs are easy to tell apart");
}));
```

A caption shown before the first sign-in is cut off with the sign-in; caption after it (or `mark()`
first).

## A probe

```js
import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";
const d = await startDemo({ name: "probe-hr", record: false, target: "deployed" });
console.log(await d.run(async () => {
  await d.signIn("manual_hr");
  console.log(JSON.stringify(await d.probe("C:/Users/<you>/scratchpad/hr-home.png"), null, 1));
}));
```

## Before and after

The "before" can only be recorded while the old screen still exists. Decide at Gate 2: when the plan's
Demo line asks for a before and after, record the before **before Gate 3 builds anything**, from the
local app on the old model. Once the change is built, the only "before" left is an environment still
on the old build (a deployed environment that hasn't had the deploy yet). With neither, say so in the
report; never fake the old screen.

1. Record the before with a name that ends in `-before` (`approve-from-the-list-before`). A re-run
   with the same name replaces the last video, so the two must have different names.
2. Build the change. Record the after with the **same** kind, size, role, path and captions where the
   screen is the same, named `-after`, in the same folder.
3. Join them, using the two `.webm` files (both at real speed):

   `node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/reel.mjs" --before <x-before.webm> --after <x-after.webm> --out <x-before-after.mp4>`

   adds a "Before" card and an "After" card and plays them one after the other; `--title "..."` adds
   a title card first. `--side` plays them side by side under Before and After labels, as long as the
   longer of the two (no `--title` there).
4. Read the contact sheet it prints, and the check lines.

## Timing

- `say` and `step` hold for the reading time. Use `wait` only to let something move, never to make a
  video longer.
- Caption *before* the action it explains when the action changes the screen, after it when the
  result is the point. The caption clears when the screen changes, so caption the new screen.
- Every stretch with actions needs a caption: more than 6 s of actions with none is `CHECK FAILED`.
- One role per video; several roles = several videos, named `<role>-<topic>`.
- Keep inside the kind's length (the table above): the checks say when a video runs over or holds a
  screen with nothing moving for 8 s or more.

## A batch

For several videos, write one `all.mjs` that runs each `startDemo(...).run(...)` in turn and prints
`ok <name>` or `FAIL <name>: <reason>`. Run them one after another, never in parallel: each holds a
seat. Read every contact sheet before reporting.
