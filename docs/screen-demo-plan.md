# Plan: screen-demo for every mendix-starter project, on the real app

**Status (2026-10-22):** approved (all three open decisions: yes to the recommendation) and built
in 0.6.0. Phase 0 passed; results in `starter-decisions.md` → *Screen demo in the real app*.
Ameristar Orion X has the manual text and the 0.6.0 plugin. Waiting on Josh: `MX_TEST_PASSWORD`.

Source: `C:\Users\Josh\Desktop\screen-demo-skill.zip` (the WebCoQuote skill: mirror-only, hard-coded
to `C:/Users/Josh/Mendix/WebCoQuote`, signs in by `?role=` on the mirror URL).

## What changes (plain language)

When the review of a change is finished, Claude records a short captioned video of the change
working in the real app, signed in as each kind of user the change affects. It runs in a hidden
browser, so nothing takes over the screen. The video is saved privately on the Desktop and
opened for Josh, and its stills also serve as the "look at each changed screen" proof that comes
next. Every new project gets this automatically; Ameristar Orion X gets it now.

## Where it sits in the workflow

- **Trigger:** the end of Gate 5. `gate-5-review` ends "Then go to Gate 6"; it becomes "Then record
  the demo (`mendix-starter:screen-demo`), then Gate 6."
- **Skipped** (one line saying so) when nothing a user sees changed, or Gate 5 itself was skipped
  (no model document, or the styling fast lane).
- **Gate 6 step 3 reuses it.** The changed-screens look takes its stills from the video instead
  of signing in again in Brave/Chrome. If Gate 6 has to fix something on a recorded screen, that
  part is re-recorded before Gate 7.
- **Gate 2 agrees the path up front:** the plan file gets a `Demo` line (the path through the
  feature, the roles, the one edge case worth seeing), so the recording isn't improvised.
- **Gate 7** lists the video path in the summary's evidence (as a local path only; it is never
  attached or posted).

## The skill: `plugins/mendix-agentic/skills/screen-demo/`

```
SKILL.md
scripts/demo-lib.mjs    startDemo(): headless Playwright, video, captions, helpers, sign-in/out
scripts/frames.mjs      N stills from a .webm (unchanged apart from path resolution)
scripts/contact.mjs     one contact-sheet image (promoted from the example into scripts/)
scripts/lib/resolve.mjs workspace root, mendix-project.json, Playwright location
reference/writing-a-demo.md   the helper API, a worked example, captions rules, troubleshooting
```

Changes from the zip:

| Area | WebCoQuote version | Generalised |
|---|---|---|
| Target | mirror, `localhost:5180` | real app: `localAppUrl` from `.claude/mendix-project.json` (already read by `run-unit-tests.mjs`), default `http://localhost:8080`; anything not localhost refused, same check as the unit-test runner |
| Paths | `C:/Users/Josh/Mendix/WebCoQuote/...` | found from the workspace root (walk up to `.claude/mendix-project.json`); scripts imported via `${CLAUDE_PLUGIN_ROOT}` as a `file:///` URL |
| Playwright | `require` from `WebCoQuote/ui/package.json` | from `<ws>/mirror/package.json` (every starter workspace has the mirror, with Playwright 1.61.1 and Chromium installed by scaffold-mirror); clear stop message if it is missing |
| Who is signed in | `?role=` on the URL | `d.signIn(role)`: fills the app's sign-in page with the Core 996 test account `<role>.1@example.invalid` |
| Password | n/a | `MX_TEST_PASSWORD` environment variable, same value as the private `CONST_TestAccountPassword`. Never written to a file, script, log or caption |
| Waiting | fixed sleeps | `d.settle()`: waits for Mendix's progress indicator to clear, then a short pause; sleeps only for caption reading time |
| Output | `Desktop\artifacts\recordings\<name>.webm` | `Desktop\artifacts\recordings\<project>\<ticket>\<ticket>-<role>-<topic>.webm` |
| Data | mirror's fixed world | the local database; the demo starts from a Core 996 seed scenario, or creates what it needs through the UI on camera |
| Honest captions | what the mirror can't show | what the local run can't show (no mail sent locally, scheduled events not running, SSO not configured) |

## The licence-seat problem (the reason the old skill refused the real app)

The zip's rule: every scripted sign-in on the real app took a seat that wasn't given back, until
"The current license does not allow more users to sign in". A local unlicensed run allows only a
few concurrent users, and a headless browser that closes without signing out leaves its session
alive until it times out. The design:

1. **Sign out every time.** `finish()` signs out of the app before closing the browser, in a
   `finally`, so a failed script still gives its seat back.
2. **One sign-in per role per demo.** Roles switch by sign-out then sign-in in the same browser,
   never a new browser per step.
3. **Before recording, check the room.** If the app reports the licence limit, stop and restart
   the local app (`allowRunApp` is true here; it asks where it isn't) instead of retrying.
4. **Prove it first (phase 0 below).** Whether signing out actually frees the seat on 11.15 is
   not yet verified. If it doesn't, the fallback is: restart the app before each recording run,
   and cap a run at the number of roles the change touches.

Gate 6's existing browser sign-ins have the same problem; reusing the video's stills there
removes them.

## Build order

0. **Spike, Ameristar Orion X, local app:** sign in and out 10 times headlessly as one test
   account, then sign in from Brave. Pass = no licence message. Also confirm the sign-in page's
   field names (the theme's own sign-in page from scaffold-theme), and that the test accounts exist
   in the local database. Result goes in `docs/starter-decisions.md`.
1. **Starter plugin:** the skill above; edits to `gate-2-plan` (Demo line in the plan template),
   `gate-5-review` (trigger), `gate-6-verify` (step 3 reuses the video), `gate-7-summary` (path
   in evidence); `scaffold-workspace/templates/CLAUDE.md` (gate table, recordings rule);
   `scaffold-core-module` / `scaffold-security` (state that `MX_TEST_PASSWORD` is how Claude gets
   the test password); README and CHANGELOG; a `plugin/test` case for the path resolver and the
   localhost refusal.
2. **Ameristar Orion X:** the same gate-table and recordings text in this workspace's `CLAUDE.md`;
   `localAppUrl` in `.claude/mendix-project.json` if the app doesn't run on 8080; Josh sets
   `MX_TEST_PASSWORD` once; refresh the installed plugin (the project uses the cached 0.1.0 copy of
   `Desktop\mendix-starter`, so the new skill only appears after a plugin update).
3. **First real use:** the next ticket here that reaches the end of Gate 5.

## Open decisions for Josh

1. **Recording vs. Gate 6's screen look:** replace the Brave look with the video's stills
   (recommended: one sign-in pass, fewer seats), or keep both.
2. **Mirror support:** keep a `target: "mirror"` option so the same skill can record at Gate 3, or
   real app only (recommended for now; the WebCoQuote copy stays as it is).
3. **Password delivery:** `MX_TEST_PASSWORD` environment variable (recommended), or Claude reads
   the private value from the local run configuration.

## Out of scope

Cloud environments (localhost only), MP4/GIF conversion, stored regression suites, changing the
WebCoQuote copy.
