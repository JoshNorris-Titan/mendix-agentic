# Writing a demo script

## The helpers (`startDemo` returns these)

`startDemo({ ticket, name, target?, askedFirst?, chrome?, base? })`: `target` defaults to the
project's `screenDemo.target`; `askedFirst: true` is needed to record the app on a mirror project;
`chrome: true` keeps the mirror's own bar; `base` overrides the URL (dev: must equal the setting).

| Helper | What it does |
|---|---|
| `signIn(role, caption?, { email }?)` | **App.** Signs out first if needed, signs in as `<role>.1@example.invalid` on the app's sign-in page, settles, captions. Throws `SIGN-IN FAILED` rather than carry on signed out. |
| `signIn(username, caption?, { password }?)` | **Dev.** Signs in on dev's own sign-in page (fields from `screenDemo.dev`), typing the username visibly. Password from the caller or the env variable `screenDemo.dev.passwordEnv` names. |
| `signOut()` | App and dev: `mx.logout()`, back to the sign-in page. Gives the session back. |
| `go(path, caption?, { user, role, case }?)` | Full page load of a path; the caption is put back after the load. **Mirror:** `{ user }` signs in as that account, `{ role }` views as a role, `{ case }` picks a data case; throws on a sign-in, URL or render error. |
| `caption(text)` | Shows or replaces the caption bar; `""` hides it. Survives page loads. |
| `tab(on = true)` | Draws the browser tab (the page's icon and title) over the page and keeps it current; `tab(false)` removes it. For favicon and tab-title changes. |
| `click(name, { inModal })` | Clicks the widget named `name` (`.mx-name-<name>`), in the top popup when `inModal`. With no popup open, `inModal` falls back to the page. **Dev:** refuses (`LOOK-ONLY`) a control that reads like a change unless a `changeAccounts` account is signed in. |
| `type(name, text, { inModal })` | Types visibly into a text box or text area. |
| `pick(name, text?, { inModal = true })` | Picks a Combo box option by text (first option when omitted). |
| `pickNth(name, indexes, { inModal = true })` | Picks the nth options (0-based) of a multi-select Combo box. |
| `radio(name, text, { inModal = true })` | Picks a Radio buttons option by its caption. |
| `filter(name, text)` / `clearFilter(name)` | Types into / clears a Data grid 2 header filter. |
| `sortBy(header, { grid }?)` | Clicks a column header by its caption, in the grid named `grid` when given. |
| `statusFilter(name, text)` | Opens a drop-down filter and picks the `[role=option]` with that text. |
| `dbl(row)` | Double-clicks a Data grid 2 row (a Playwright locator). |
| `ok()` | Dismisses a message box. |
| `settle(ms?)` / `wait(ms)` | Wait for the client to finish / hold for reading time. |
| `run(body)` | Runs the steps, then always signs out and saves; throws `STEP FAILED` with the partial video's path. |
| `page`, `modal()`, `base`, `outDir` | Raw Playwright page, the top popup (the page itself when none is open), the app URL, the folder the video goes to. |

Widget names come from the page in the live model (`pg_read_page`) or the mirror's generated page;
or dump them: `await d.page.locator("[class*=mx-name-]").evaluateAll(...)`.

## Worked example

Widget names here are illustrative; read the real ones from the page.

```js
import { startDemo } from "file:///C:/Users/Josh/.claude/plugins/cache/mendix-agentic/mendix-agentic/<version>/skills/screen-demo/scripts/demo-lib.mjs";

const d = await startDemo({ ticket: "orx-12", name: "administrator-new-account" });
console.log(await d.run(async () => {
  await d.signIn("Administrator", "Signed in as an administrator");
  await d.wait(3000);
  await d.click("navMenu-1");
  await d.caption("Accounts: everyone who can sign in");
  await d.wait(3000);
  await d.click("btnNewAccount");
  await d.type("txtEmail", "new.person@example.invalid", { inModal: true });
  await d.caption("Only the roles this administrator may hand out are offered");
  await d.pick("cbRoles", "RoleA");
  await d.wait(4000);
  await d.click("btnSave", { inModal: true });
  await d.caption("Saved. On the real system the new person is told their first password by the administrator; no email is sent.");
  await d.wait(5000);
}));
```

### On the design mirror

```js
const d = await startDemo({ ticket: "tt-812", name: "consultant-submit-week", target: "mirror" });
console.log(await d.run(async () => {
  await d.go("/Main/ConsultantDashboard", "Signed in as a consultant", { user: "demo_consultant" });
  await d.wait(3000);
  await d.type("txtHours", "8");
  await d.caption("Submit the week. In the real app this also emails the project manager; the design copy sends no mail.");
  await d.click("btnSubmit");
  await d.wait(5000);
}));
```

Account names for `{ user }` are the mirror's; a wrong one throws and the error lists them.

### On cloud dev, with the browser tab drawn

```js
const d = await startDemo({ ticket: "tt-730", name: "browser-tab-icon-and-title-dev", target: "dev" });
console.log(await d.run(async () => {
  await d.caption("The browser tab now shows the app's icon and the page's name (tab drawn on top: the recording has no browser frame)");
  await d.tab();
  await d.signIn("manual_consultant", "Signed in as a consultant");   // password from the env variable in settings
  await d.wait(5000);
  await d.caption("Each screen names itself in the tab, so several open tabs are easy to tell apart");
  await d.click("navReports");
  await d.wait(5000);
}));
```

`${CLAUDE_PLUGIN_ROOT}` gives the plugin folder; turn it into a `file:///` URL with forward
slashes (Windows paths are refused by the ESM loader).

## Timing

- Hold a short caption about 3 s, a two-line one about 5 s (`d.wait`).
- Caption *before* the action it explains when the action changes the screen, after it when the
  result is the point.
- 30–90 seconds per video. One role per video; several roles = several videos in the ticket's
  folder, named `<role>-<topic>`.

## A batch

For several videos (one per role, or one per requirement), write one `all.mjs` that calls a
`demo(name, body)` wrapper per video and prints `ok <name>` or `FAIL <name>: <reason>`, then make
a contact sheet of every video before reporting. Run them one after another, never in parallel:
each holds a seat.

## Useful snippets

```js
// Scroll a wide grid sideways so its last columns are in view.
await d.page.locator(".mx-name-dgOrders").evaluate((g) => {
  for (const el of [g, ...g.querySelectorAll("*")]) if (el.scrollWidth > el.clientWidth + 20) el.scrollLeft = el.scrollWidth;
});

// A grid row by its text.
const row = d.page.locator(".mx-name-dgOrders [role=row]", { hasText: "TEST-0003" }).first();
await d.dbl(row);
```
