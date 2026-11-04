---
id: SPB-110
title: "The suite installs and locks the mirror's machinery as a managed copy"
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-110 — The suite installs and locks the mirror's machinery as a managed copy

## Context

Josh chose (SPB-099 section 4) a managed copy for the mirror's machinery: the suite holds it, one
command installs or upgrades it in a project's mirror, and a check refuses edits to suite files inside a
project. The project's own content (screens, fixtures, theme, generated flows, baselines, overrides) is never
touched. Decided in SPB-099 (2026-11-03); the record is `reviews/spb-099-proposal.html` and SPB-099's Notes. SPB-098 found Titan Time's copy differing from the template in 28 files and WebCoQuote's in 35.

## Acceptance criteria

- [x] A manifest in the suite says which mirror files are machinery; everything else is project content
- [x] One command installs or upgrades the machinery in a project's mirror and records the suite version and each file's fingerprint
- [x] A check at session start and before the mirror step refuses when a machinery file was edited in the project, and says to send the edit to the suite or move it to the project's overrides
- [x] ~~Titan Time's and WebCoQuote's edits to their machinery are merged into the suite (or moved to their overrides), each with a reason~~ Moved to SPB-126 by Josh at Gate 1 (2026-11-03)
- [x] An upgrade on a proof copy leaves its screens and data untouched and its mirror checks green

## Notes

**Research (2026-11-03), for Gate 1 (`reviews/spb-110-gate-1.html`).** `diff -rq` of the starter's
`scaffold-mirror/template` against each mirror, limited to engine paths (`src/{app,components,data,expr,model,layouts,pages,flows}`,
`translator`, `scripts`, `theme`, `test/{S2,golden}`, root config): Titan Time `ui/` 68 files, WebCoQuote `ui/` 160,
Ameristar `mirror/` 20 (about 12 of them engine rather than project content). SPB-098's 28/35 counted `scripts/` and
`translator/` only. Drift runs both ways: e.g. the template's `translator/port/port.ts` has the Ameristar list-replace
fallback that Titan Time lacks, and Titan Time's still says `titan-mirror/port@1`. File dates are no guide (the split rewrote
the template's mtimes). Brookfield's mirror is `C:\Users\Josh\code\JoshNorris-Titan\Brookfield\mirror`.

**Gate 1 approved 2026-11-03** (`reviews/spb-110-gate-1.html`): the Titan Time and WebCoQuote sort moved to its own
ticket, SPB-126 (criterion 4 there); Brookfield and Ameristar switch in their own moves (SPB-102); this ticket proves on a copy.

**Evidence (2026-11-03).** Commits `46c07ca`, `7f849be`, `f214a65`; suite 1.6.0, starter 1.1.0. Page: `reviews/spb-110-evidence.html`.
1. Manifest: `plugins/mendix-agentic/mirror/machinery.json`; `classify()` gives 221 engine, 24 content, `package.json`
   merged, `EXTRACTION.md` not installed. The template moved from the starter to `plugins/mendix-agentic/mirror/template`.
2. One command: `mirror/engine.mjs upgrade` writes `<mirror>/.mendix-agentic/engine.json` (suite version, each engine
   file's fingerprint, the sync guard scripts). The starter's `create-mirror.mjs` runs it: on a scratch workspace,
   `record engine - installed: suite 1.5.0 engine, 224 files` (before the review moved package files out).
3. Check: `npm run sync` runs `scripts/engine-check.mjs` first; on the proof copy an appended line in `src/data/xpath.ts`
   gave `engine-check: REFUSED ... src/data/xpath.ts (edited)`. Gate 3 step 1 runs `engine.mjs check`; session start
   names the file (test `the session-start hook says so...`). Tests: `node --test plugins/mendix-agentic/test/*.test.mjs`
   159 pass, 0 fail (12 new in `mirror-engine.test.mjs`).
4. Moved to SPB-126.
5. Proof copy `C:\Users\Josh\Mendix\spb-110-proof` (SPB Starter's workspace, checkout and mirror copied): adopted at the
   1.5.0 engine (the template at HEAD before this ticket; CLAUDE.md listed as differing, taken), upgraded to 1.6.0:
   add `scripts/engine-check.mjs`, update `CLAUDE.md`, merge scripts `engine:check` and `presync` into `package.json`.
   The other 92 project files byte-identical (fingerprint snapshot before/after). `engine:check` OK, `typecheck`, `lint`
   0, `flows:check` SAME (22 files), `npm test` 580/580. `npm run sync` gives the same verdict as the original SPB Starter
   mirror before any change (`OUT OF SYNC — freshness`: the checkout's 2 edited SCSS files waiting on an app run; the copy's
   checkout has no git history). Ameristar and Brookfield copies (scratchpad): `upgrade` refused, listing 9 and 4 files,
   nothing written.

**Cold reviews.** Two fresh agents, none of this session's context, read-only. First (on `46c07ca`): package.json locked
would refuse every project not on 11.15.0 (now merged, not locked); changelog entries missing (CRLF made my edit a no-op;
added); reclassified files deleted (now untracked); no downgrade guard (added); `REFUSED` also used for setup problems
(now `CANNOT RUN`); option parsing; record paths outside the mirror; where per-app mirror notes go. All fixed in `7f849be`.
Second (on `7f849be`): nothing blocking; engines overwritten, suite-pinned versions silently kept, sync guard scripts
unchecked, prerelease order, `status` stopping on an older suite, an unparsable package.json with `--take-suite`,
indentation and line endings of the merged file, a damaged record silent at session start, the REFUSED heading. All fixed.

Close-out (2026-11-03): Josh approved `reviews/spb-110-evidence.html` ("Approved, close it"). Board: SPB-126 to ready (criteria written, unblocked); SPB-104 kept in backlog behind SPB-126 (note there); nothing filed or cancelled; no decision records. The proof workspace `C:\Users\Josh\Mendix\spb-110-proof` is a throwaway copy, safe to delete.
; nothing filed or cancelled; no decision records. The proof workspace `C:\Users\Josh\Mendix\spb-110-proof` is a throwaway copy, safe to delete.
