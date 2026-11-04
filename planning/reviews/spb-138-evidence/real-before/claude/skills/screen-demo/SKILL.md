---
name: screen-demo
description: Record a short captioned video of a feature working in the UI mirror, in a hidden (headless) browser so nothing takes over Josh's screen, saved as a .webm under Desktop\artifacts\recordings and opened for him. Use when Josh says "/screen-demo", "record a demo", "screen recording", "make a video of it working", "show me it working" as a video, or asks for a recording of a step at Gate 2 hand-off.
---

# Screen demo — a captioned recording of the mirror

A headless Playwright browser drives the mirror's dev server and records video. Captions are injected as a
bar at the bottom of the page so the video explains itself. Nothing appears on Josh's screen until the
finished file is opened.

## Rules

- **Mirror only.** Record `http://localhost:5180` (the mirror's dev server). Never record the running Mendix app
  (localhost:8080): every scripted sign-in there takes a license seat and seats are not released
  ("The current license does not allow more users to sign in"). If Josh asks for the real app, say so and ask first.
- **Private.** Recordings of the mirror are for Josh only (root `CLAUDE.md` → *Confidentiality*). Save them only under
  `C:\Users\Josh\Desktop\artifacts\recordings\`; never attach, upload, post or suggest sharing them.
- **Captions tell the truth.** Where the mirror can't show something (no email account, data sources that run
  once, no real upload), the caption says so in plain words and says what the real app does.
- **Captions are plain language**, the same vocabulary rules as Gate 1: what the person sees and does, no page,
  flow, entity or widget names.

## Steps

1. **Dev server up?** Check `http://localhost:5180` answers. If not, start it from `ui\`:
   `npm run dev -- --port 5180 --strictPort` (background). Don't start a second one.
2. **Write the demo script** in `$CLAUDE_JOB_DIR/tmp/<name>.mjs` (never in `ui\` or the checkout), using the helpers:

   ```js
   import { startDemo } from "file:///C:/Users/Josh/Mendix/WebCoQuote/.claude/skills/screen-demo/scripts/demo-lib.mjs";
   const d = await startDemo({ name: "jj4784-71-step1-purchasing" });   // kebab-case: ticket + step + topic
   await d.go("/SalesQuotation/Homepage?role=SalesAssociate", "Signed in as a salesperson");
   await d.wait(3000);
   await d.click("cntTileRFQWorklist");
   await d.caption("RFQ Worklist → Create new RFQ");
   await d.click("btnCreateRFQ");
   await d.pick("cbQuote", "31877");      // combo box option by text; omit text for the first option
   await d.dbl(d.page.locator(".mx-name-dgRFQWorklist [role=row]", { hasText: "Draft" }).first());
   await d.ok();                           // dismiss a message box
   console.log(await d.finish());          // saves Desktop\artifacts\recordings\<name>.webm
   ```

   - The import must be a `file:///` URL (Windows paths are rejected by the ESM loader).
   - Switch user with `?role=<UserRole>` on the URL (roles in `ui\src\context.ts`). Each `go` reloads the page,
     so call `caption` again after it (pass the text as `go`'s second argument).
   - Hold each caption long enough to read: ~3 s for a short one, ~5 s for two lines (`d.wait`).
   - Widgets are found by Mendix name (`.mx-name-<name>`); read the page TSX or dump `[class*=mx-name-]` to find them.
   - Aim for 30–90 seconds: one path through the feature, then the edge case worth seeing.
3. **Run it**: `node "$CLAUDE_JOB_DIR/tmp/<name>.mjs"` (allow a few minutes). It prints the saved path.
4. **Check it before handing over.** Pull stills and look at a few:
   `node "C:/Users/Josh/Mendix/WebCoQuote/.claude/skills/screen-demo/scripts/frames.mjs" <video.webm> "$CLAUDE_JOB_DIR/tmp/frames" 8`
   then Read 2–3 of the PNGs. If a step missed (wrong popup, caption over the thing it describes), fix the script
   and record again.
5. **Open it** for Josh: `Start-Process "<path>.webm"` (opens in his default player; Chrome or Edge play .webm).
6. **Report** in the quiet-mode shape: the path, a numbered list of what the video shows, and anything the mirror
   couldn't show. Offer MP4/GIF only if he asks (needs a full ffmpeg; Playwright's bundled one is VP8-only).

## A batch of demos

`examples/jj4784-subtasks/` is a worked batch (one video per Jira subtask): `common.mjs` (shared steps: grid filter,
sort, status filter, sideways grid scroll, Create new RFQ), `all.mjs` (`node all.mjs [name-filter]` records all or
one into a folder) and `contact.mjs` (`node contact.mjs <video> <out.png> [N]`: one image of N stills, the fastest
way to check a whole video). Copy them to `$CLAUDE_JOB_DIR/tmp` and adapt; check every video's contact sheet before
reporting, and fix the mirror or the script when a still shows an unresolved-marker box or a caption that isn't true.

## Troubleshooting

- **Summary counts that a data source computes don't recount** in the mirror after a reopen (data sources run once
  per world). Don't caption a recount; say it is checked in the app.
- **Wide grids hide the last columns** at 1440px: scroll the grid sideways (`scrollGrid` in the example) before a
  caption talks about them.

- **Combo box won't open**: click `.widget-combobox-input-container`, not the input (`pick` does this).
- **Multi-select menu stays open** and blocks the next click: `pick` clicks the popup header after Escape.
- **A stale first option is clicked**: options are filtered to `:visible` and the menu header is skipped.
- **Video shows a blank page**: the dev server was down or the role/page URL was wrong; check step 1 and the URL.
