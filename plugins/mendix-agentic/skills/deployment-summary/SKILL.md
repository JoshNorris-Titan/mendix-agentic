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

`<KEY>` is `jira.project`. Keep each git command simple and on its own: `guard-git` refuses a loop or
a `$(git …)` substitution it cannot parse.

**Commit messages are not evidence.** Studio Pro commits are often "fix" or "Changes". In the first
run of this skill, two of ten commits named a ticket.

## 3. Commits to tickets

With a ticket system (`jira.site` and `jira.project` in `.claude/mendix-project.json`, and its
connector available): one search, on the site `jira.cloudId` names (else `jira.site`), for every
ticket in the project updated since the old build's date, asking for `summary`, `status` and `resolutiondate`, then a second search on the candidates
for `comment`. A large reply is saved to a file; read it with Python and
`sys.stdout.reconfigure(encoding="utf-8")`, because the Windows console is cp1252 and Gate 6
summaries contain arrows. Without one: the `work/plans/` history and the Gate 6 summaries in
`git log` are the sources.

Match on, strongest first:

1. **a ticket ID in the commit message**, or in a doc the commit changed;
2. **what the commit touched** against the ticket's own record of what it changed (its named
   microflows, pages, actions and theme files): the posted Gate 6 summary (*AI Generated Summary*),
   or, when none was posted, the ticket's `EVIDENCE.md` under `<screenDemo.dir>\<project>\<ticket>\`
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

Each ticket's Gate 4 `screen-demo` recording is the first choice:
`Desktop\artifacts\recordings\<project>\<ticket>\`. Watch its contact sheet before using it; a
recording from before a later fix is out of date.

A ticket with no recording gets one through `screen-demo`, which records **the local run only** — a
Cloud environment is refused, and this skill does not change that. The local run must hold the new
build (the checkout at `<new>` or later); say so in the page's footer. Rules that matter here:

- **Probe before recording.** One throwaway script per role that signs in, screenshots and dumps the
  `mx-name-*` classes, to find data in the state the ticket needs. Delete the probe videos
  afterwards.
- **Look, don't change** when the data matters to someone. Hover a button that writes, caption what
  it does, and say it is not pressed; the page repeats that as the ticket's `note`.
- **Changes outside the page** (a favicon, a tab title) have nothing to film in a headless browser:
  draw a tab over the page from the live `<link rel=icon>` and `document.title`, and say so in the
  caption.
- Write scripts with the **Write** tool, not a shell heredoc (an apostrophe in a caption breaks one).
  Run them one after another; contact-sheet each.

## 6. The folder

`Desktop\artifacts\<app>-<environment>-demos-<yyyy-mm-dd>\`. Copy each video in as
`<KEY>-<n> - <plain title>.webm` (`… (1 of 2) - …` when there are two), and write a `README.txt` with
one plain line per ticket. The originals stay where `screen-demo` put them.

## 7. The page

Write the spec (`examples/spec.json`): `appName`, a `title` that is a name ("Orders November
Changes"), `intro`, `facts` (version, date, environment), one entry per video ticket — `key`, `who`
(roles), `title`, `body`, optional `note`, `videos` — and `alsoIn` for the rest.

The words are Gate 1's: what the person using the app sees and why it helps, no microflow, page,
entity or widget names, short active sentences. Start from the ticket's Gate 1 wording and cut it to
three or four sentences.

```
node "${CLAUDE_PLUGIN_ROOT}/skills/deployment-summary/scripts/build-page.mjs" <spec.json>
node "${CLAUDE_PLUGIN_ROOT}/skills/deployment-summary/scripts/check-page.mjs" <page.html>
```

`build-page` embeds each video **once** (its `<video>` src; the download link copies it at load,
which halves the file), fills in each video's length from the file, and zips the page beside it.
`check-page` (run from the workspace root; it uses the suite's Playwright, as `screen-demo` does) confirms every video
loads, every download link is wired, no script error, and no sideways scroll at 400 px. Fix and
rebuild once if it fails.

**Local only.** It is not published as an Artifact: Josh cannot open claude.ai artifact links, and a
page with video is far past the 16 MB publish limit.

## 8. Hand it over

```powershell
Start-Process "<page.html>"; explorer.exe /select,"<page.zip>"
```

"Compress it" means **zip it**, not re-encode the videos (Playwright's bundled ffmpeg cannot decode
the VP8 it records). If the zip is over 25 MB, say it is too big for most email and suggest a shared
drive or Teams.

Report in the quiet-mode shape: the page and zip paths, which videos were reused and which recorded,
any video that describes a step instead of showing it, and ticket statuses that don't match the
build.
