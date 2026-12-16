# Writing a demo script

## startDemo

`startDemo({ name, kind?, ticket?, folder?, target?, base?, title?, subtitle?, end?, ... })` — `name` is the file
name (kebab-case). The rest:

| Option | Default | What it does |
|---|---|---|
| `kind` | `"proof"` | `"proof"`, `"demo"` or `"tutorial"` (SKILL.md, *Which kind*) |
| `ticket` | — | required for proof (its folder); a demo's or tutorial's folder when `folder` isn't given |
| `folder` | — | demo / tutorial: a subfolder (`"release-4-2"`, `"help-page"`) |
| `target`, `base` | the project's `screenDemo.target` | `"app"` or `"deployed"`; `base` overrides the URL (deployed: must equal the setting) |
| `title`, `subtitle` | — | demo / tutorial: the title card where the video starts |
| `end` | — | demo / tutorial: the end card, `"text"` or `{ title, subtitle }` |
| `preset` | by kind | `"standard"` (1440x900), `"hd"` (1920x1080, app at 125 %), `"tutorial"` (1920x1080, 150 %) |
| `width`, `height`, `zoom` | the preset's | override the size and the page zoom |
| `device` | — | `"phone"` or `"tablet"`: the real narrow layout |
| `pointer` | `true` | the drawn pointer and click marks |
| `captionPosition` | `"auto"` | `"top"` or `"bottom"` to fix it |
| `hide`, `mask` | the project's `screenDemo.hide` / `.mask` | more selectors to hide, more text to swap (`{ "manual_pm": "Alex Morgan", "/E2E \\w+/": "Northwind" }`) |
| `setup`, `teardown` | — | `async (s) => {...}`: steps in their own browser with no video, before and after (make and remove demo data) |
| `record` | `true` | `false`: look only (probes, screenshots); no video |
| `cutSignIn` | `true` | `false` keeps the sign-in at the start (see `mark()`) |
| `timeout` | `8000` | how long a step waits for its widget, in ms |
| `maxSeconds` | `300` | the whole run's limit (`TOO LONG`) |
| `slowMo` | 150 (tutorial 200) | ms between browser actions |
| `mp4` | demo / tutorial | make the `.mp4` copy |

## The helpers (`startDemo` returns these)

Every helper that takes a widget `name` (`.mx-name-<name>`) acts on the first **visible** match; pass
`{ nth }` for another, `{ inModal: true }` for one inside the top popup, or a Playwright locator instead
of the name.

| Helper | What it does |
|---|---|
| `signIn(role, caption?, { email }?)` | **App.** Signs out first if needed, signs in as `<role>.1@example.invalid`, settles, captions. Throws `SIGN-IN FAILED` rather than carry on signed out. |
| `signIn(username, caption?, { password }?)` | **Deployed.** Signs in on the environment's own sign-in page (fields from `screenDemo.deployed`), typing the username visibly. |
| `signOut()` | Back to the sign-in page; gives the session back. |
| `go(path, caption?)` | Full page load of a path (with or without the leading slash). |
| `caption(text, { pin }?)` | Shows or replaces the caption; `""` hides it. Clears itself when the screen changes unless pinned. |
| `say(text, { hold }?)` | Caption, held as long as it takes to read (about 2.5 words a second, at least 2.5 s). |
| `step(text, { hold }?)` | A numbered step: "Step n" badge, held to read, a still when it's done, a line in the step list and the chapters. |
| `chapter(title, subtitle?)` | A chapter card for 2.5 s, and a chapter. |
| `card(title, subtitle?, { seconds })` | Any full-screen card. |
| `click(name, { inModal, nth, pause, timeout }?)` | Pointer, click, then waits for the app (server calls and progress bar). **Deployed:** look only unless a `changeAccounts` account is signed in: refuses (`LOOK-ONLY`) a control that reads like a change (the word list is in SKILL.md, *Look, don't change*), and every step's save or delete request to the app is refused at the network, whatever caused it. Close and Cancel go ahead. |
| `hover(name)` / `point(name)` | Moves the pointer onto it without clicking, and holds. |
| `highlight(name, label?, { spot, hold }?)` / `highlight(false)` | Outlines it (and with `spot`, dims the rest) until cleared. |
| `zoom(name, factor = 1.6, { hold }?)` | Eases in on it, holds, eases back. Never further than keeps it on screen. |
| `type(name, text, { inModal, commit = true }?)` | Types visibly, then Tab so Mendix takes the value. **Deployed, look only:** a widget whose name reads as a change is refused, and an on-change save is refused at the network (`LOOK-ONLY`); so for `pick`, `pickNth` and `radio`. |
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
| `page`, `modal()`, `base`, `outDir`, `kind`, `frame` | Raw Playwright page, the top popup, the app URL, the folder, the kind, the size. |

## The import

```js
import { startDemo } from "file:///<the installed plugin root, forward slashes>/skills/screen-demo/scripts/demo-lib.mjs";
```

`${CLAUDE_PLUGIN_ROOT}` is the installed plugin's folder: expand it, turn its backslashes into forward
slashes, and put it after `file:///` (Windows paths are refused by the ESM loader). Never copy a path
with a version number in it from an older script.

## A proof (the default)

Widget names here are illustrative; probe the real ones.

```js
const d = await startDemo({ ticket: "orx-12", name: "administrator-new-account" });
console.log(await d.run(async () => {
  await d.signIn("Administrator", "Signed in as an administrator");
  await d.wait(2000);
  await d.click("navMenu-1");
  await d.say("Accounts: everyone who can sign in");
  await d.click("btnNewAccount");
  await d.type("txtEmail", "new.person@example.invalid", { inModal: true });
  await d.highlight("cbRoles", "Only the roles this administrator may hand out", { inModal: true });
  await d.pick("cbRoles", "RoleA");
  await d.highlight(false);
  await d.click("btnSave", { inModal: true });
  await d.say("Saved. On the real system the new person is told their first password by the administrator; no email is sent.");
}));
```

## A tutorial

One task, one role, from the start to the result. Steps, not paragraphs.

```js
const d = await startDemo({
  kind: "tutorial", target: "deployed", folder: "help-page", name: "consultant-submit-a-week",
  title: "How to submit your week", subtitle: "For consultants", end: "Your week is with your approver",
  mask: { "manual_consultant": "Jordan Smith" },
});
console.log(await d.run(async () => {
  await d.signIn("manual_consultant", "Your timesheets");      // deployed: password from the env variable
  await d.step("Open the week you worked");
  await d.click(d.row("dgWeeks", "Mar 2"));
  await d.step("Enter your hours for each day");
  await d.type("txtMonday", "8");
  await d.type("txtTuesday", "7.5");
  await d.step("Press Submit");
  await d.highlight("btnSubmit", "Submit", { hold: 800 });
  await d.click("btnSubmit");                                    // a change account on deployed
  await d.highlight(false);
  await d.say("Sent: the week now shows Waiting for approval");
}));
```

## A feature demo

```js
const d = await startDemo({
  kind: "demo", folder: "release-4-2", name: "approve-from-the-list",
  title: "Approve a quote without opening it", subtitle: "New in release 4.2", end: "Available now on Acceptance",
});
console.log(await d.run(async () => {
  await d.signIn("Manager", "Quotes waiting for a manager");
  await d.zoom("dgQuotes", 1.3, { hold: 1500 });
  await d.say("Each waiting quote now has its own Approve button");
  await d.hover("btnApproveRow");
  await d.say("One press approves it, and the next quote moves up");
}));
```

## Making and removing demo data

```js
const d = await startDemo({
  kind: "tutorial", name: "hr-close-the-month", title: "How to close the month",
  setup: async (s) => { await s.signIn("Administrator"); await s.go("p/test-utilities"); await s.click("btnSeedMonth"); },
  teardown: async (s) => { await s.signIn("Administrator"); await s.go("p/test-utilities"); await s.click("btnClearMonth"); },
});
```

`setup` and `teardown` run in their own browser with no video. On a deployed environment they use a
`changeAccounts` account.

## In a deployed environment, with the browser tab drawn

```js
const d = await startDemo({ ticket: "tt-730", name: "browser-tab-icon-and-title-dev", target: "deployed" });
console.log(await d.run(async () => {
  await d.signIn("manual_consultant", "Signed in as a consultant");
  await d.tab();
  await d.say("The browser tab now shows the app's icon and the page's name (tab drawn on top: the recording has no browser frame)", { pin: true });
  await d.click("navReports");
  await d.say("Each screen names itself in the tab, so several open tabs are easy to tell apart");
}));
```

A caption shown before the first sign-in is cut off with the sign-in; caption after it (or `mark()`
first).

## A probe

```js
const d = await startDemo({ name: "probe-hr", record: false, target: "deployed" });
console.log(await d.run(async () => {
  await d.signIn("manual_hr");
  console.log(JSON.stringify(await d.probe("C:/.../scratchpad/hr-home.png"), null, 1));
}));
```

## Timing

- `say` and `step` hold for the reading time. Use `wait` only to let something move.
- Caption *before* the action it explains when the action changes the screen, after it when the
  result is the point. The caption clears when the screen changes, so caption the new screen.
- One role per video; several roles = several videos, named `<role>-<topic>`.
- Keep inside the kind's length (proof 90 s, demo 120 s, tutorial 60 s): the checks say when a video
  runs over or holds a screen with nothing moving for 8 s or more.

## A batch

For several videos, write one `all.mjs` that runs each `startDemo(...).run(...)` in turn and prints
`ok <name>` or `FAIL <name>: <reason>`. Run them one after another, never in parallel: each holds a
seat. Read every contact sheet before reporting.
