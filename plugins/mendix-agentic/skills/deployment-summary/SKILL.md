---
name: deployment-summary
description: Work out every ticket a new build of a mendix-agentic app carries that a target Mendix Cloud environment (usually Production) does not, then build a page for management — a short plain-language explanation of each user-facing ticket with its screen-demo recording embedded, and a one-line list of the rest — as a single self-contained HTML file, zipped and shown in Explorer. Read-only on every environment. Use when Josh says "/deployment-summary", "what's in this deployment", "list the tickets in this build", "make the release page for management", "summarize what went to acceptance", or after a deploy when he wants it written up.
---

# Deployment summary — the tickets in a build, written up for management

Read-only. It never deploys, restarts or changes an environment, never changes a ticket, and never
commits. **Not** a gated change: it touches nothing in the model, so run it straight through.

Ported from Titan Time's skill (2026-10-28), first used for a ten-commit Acceptance build there.
`examples/spec.json` is the page spec's shape.

## 1. Which build, against which

Default: the build on **Acceptance** (or whichever environment Josh just deployed) against
**Production**. Ask only if it is genuinely unclear.

```
node "${CLAUDE_PLUGIN_ROOT}/skills/deployment-summary/scripts/builds.mjs"
```

It prints each environment's status, `ModelVersion` and the commit it was built from (the last part
of `ModelVersion`). The token and app come from the same places as `check-logs`: `MENDIX_PAT` (only
the `mx:deployment:read` scope) and `cloud.appId` / `cloud.subdomain` in
`.claude/mendix-project.json`. `NO-TOKEN` or `NO-APP`: stop and give Josh the line it printed.

The range is `<target commit>..<new commit>` in the app checkout.

## 2. The commits

```bash
git -C <checkout> log --format='%h %ad %s' --date=short <old>..<new>
git -C <checkout> log -1 --format='%ad' --date=iso <old>
git -C <checkout> diff <old> <new> -- '*.md' '*.js' '*.scss' '*.html' | grep -oE '<KEY>-[0-9]+' | sort | uniq -c
git -C <checkout> log --stat <old>..<new>
```

`<KEY>` is `jira.project`. These commands only read; keep each one simple and on its own.

**Commit messages are not evidence.** Studio Pro commits are often "fix" or "Changes". In the first
run of this skill, two of ten commits named a ticket.

## 3. Commits to tickets

With a ticket system (`jira.site` and `jira.project` in `.claude/mendix-project.json`, and its
connector available): one search, on the site `jira.cloudId` names (else `jira.site`), for every
ticket in the project updated since the old build's date, asking for `summary`, `status` and `resolutiondate`, then a second search on the candidates
for `comment`. A large reply is saved to a file; read it with Python and
`sys.stdout.reconfigure(encoding="utf-8")`, because the Windows console is cp1252 and ticket
summaries contain arrows. Without one: the `work/plans/` history and the ticket summaries in
`git log` are the sources.

Match on, strongest first:

1. **a ticket ID in the commit message**, or in a doc the commit changed;
2. **what the commit touched** against the ticket's own record of what it changed (its named
   microflows, pages, actions and theme files): the posted ticket summary (*AI Generated Summary*),
   or, when none was posted, the ticket's `EVIDENCE.md` under `Desktop\artifacts\recordings\<project>\<ticket>\`
   (where `cloud-dev-proof` writes it) and the ticket's own description;
3. **dates**: a summary or `EVIDENCE.md` written the day before a commit, with nothing else to
   explain that commit.

Then exclude: a ticket marked Done **before** the old build's commit date is already in the target,
and so is one Done between that date and the first new commit when **no commit falls in between**. A ticket still To Do with
nothing touching it is not in the build.

Give Josh the table — ticket, what it changes in one plain line, ticket status — and say how each was
matched, marking *confident* (ID or named elements) against *by date only*. Flag any ticket whose code
is in the build while the ticket is still To Do or In Progress, and any start-up migration (it runs
on the target's first start; read its log with `check-logs` afterwards).

**Stop here** unless Josh asked for the page as well: the table is the answer to "what's in it".

## 4. Which get a video

Josh picks. He names the user-facing ones; the rest go in the one-line list at the bottom. Do not
choose for him.

## 5. The videos

Each ticket's proof recording from QA is the first choice:
`Desktop\artifacts\recordings\<project>\<ticket>\`. Watch its contact sheet before using it; a
recording from before a later fix is out of date.

A ticket with no recording gets one through `screen-demo` as a **demo** (`kind: "demo"`, a `title` per
video, and a `folder` in kebab-case, lower case with dashes, such as `"titan-time-acceptance-2026-12-15"`;
a name with capitals or spaces is refused): the app drawn larger, title and end cards, subtitles and an
`.mp4`. Record the environment being summarised (`target: "deployed"`, its
*A deployed environment* rules) when `screenDemo.deployed.url` names it; otherwise the local run,
which must hold the new build (the checkout at `<new>` or later): say which in the page's footer.
Follow `screen-demo`'s own rules; the ones that matter most here:

- **Probe before recording**, with `startDemo({ record: false })` and `d.probe()`: it leaves no video.
- **Look, don't change** when the data matters to someone: `d.hover()` the button that writes, caption
  what it does, and say it is not pressed; the page repeats that as the ticket's `note`.
- **Test data is fine off production.** A development or test environment holds test data, and nothing
  there is flagged. `screenDemo.mask` and `screenDemo.hide` can still dress the video (a believable
  name, no chat bubble). On production (only with `screenDemo.deployed.production`), names in
  `screenDemo.mustNotAppear` stop the run, and the `ON SCREEN` line lists test-looking names.
- **Changes outside the page** (a favicon, a tab title): `d.tab()` draws the tab; say so in the caption.
- Run the scripts one after another and Read each contact sheet (`CONTACT` line).

**One video for the whole release:** once the spec (step 7) is written,
`node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/reel.mjs" <spec.json>` joins every ticket's
videos, each after a card with its title, into `<output>-reel.mp4` beside the page, and prints its
contact sheet and checks. Name it in the folder's `README.txt`, and say in the page's intro that one
video of every change is in the folder. The page doesn't link it: the page travels on its own, and the
reel would double its size.

## 6. The folder

`Desktop\artifacts\<app>-<environment>-demos-<yyyy-mm-dd>\`, in kebab-case
(`titan-time-acceptance-demos-2026-12-15`). Copy each video in as `<KEY>-<n> - <plain title>.mp4`
(`… (1 of 2) - …` when there are two), and its subtitles beside it under the same name with `.vtt`, so
the page shows them. A recording with no MP4 gets one first:
`node "${CLAUDE_PLUGIN_ROOT}/skills/screen-demo/scripts/export.mjs" <video.webm> mp4`. Write a `README.txt`
with one plain line per ticket. The originals stay where `screen-demo` put them.

## 7. The page

Write the spec (`examples/spec.json`): `appName`, a `title` that is a name ("Orders November
Changes"), `intro`, `facts` (version, date, environment), one entry per video ticket — `key`, `who`
(roles), `title`, `body`, optional `note`, `videos` — and `alsoIn` for the rest.

The words are the Project Manager's: what the person using the app sees and why it helps, no microflow, page,
entity or widget names, short active sentences. Start from the ticket's approved summary and cut it to
three or four sentences.

```
node "${CLAUDE_PLUGIN_ROOT}/skills/deployment-summary/scripts/build-page.mjs" <spec.json>
node "${CLAUDE_PLUGIN_ROOT}/skills/deployment-summary/scripts/check-page.mjs" <page.html>
```

`build-page` embeds each video **once** (its `<video>` src; the download link copies it at load,
which halves the file) with its subtitles (the `.vtt` of the same name beside it, or the video's
`subtitles` field), fills in each video's length from the file, and zips the page beside it.
`check-page` (run from the workspace root; it uses the suite's Playwright, as `screen-demo` does) confirms every video
loads, every download link is wired, no script error, and no sideways scroll at 400 px. Fix and
rebuild once if it fails.

**Local only.** It is not published as an Artifact: Josh cannot open claude.ai artifact links, and a
page with video is far past the 16 MB publish limit.

## 8. Hand it over

```powershell
Start-Process "<page.html>"; explorer.exe /select,"<page.zip>"
```

"Compress it" means **zip it**. The MP4s are already small: screen-demo encodes them at a quality that
keeps small text readable and takes still stretches out. Re-encoding them smaller would blur the text,
so don't, even though the suite's full ffmpeg could. If the zip is over 25 MB, say it is too big for
most email and suggest a shared drive or Teams, or fewer videos on the page.

Report in the quiet-mode shape: the page and zip paths, which videos were reused and which recorded,
any video that describes a step instead of showing it, and ticket statuses that don't match the
build.
