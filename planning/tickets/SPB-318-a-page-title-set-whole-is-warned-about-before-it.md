---
id: SPB-318
title: A page title set whole is warned about before its other languages are lost
type: task
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-318 — A page title set whole is warned about before its other languages are lost

## Context

Found by SPB-308 on 11.15.0 and 11.16.1: `ped_update_document` on `/title` with a whole value drops the title's other languages, with no error. The docs say to set `/title/translations/<n>/text` instead.

## Acceptance criteria

- [x] A write that would drop a translation is refused or warned about before it is sent, naming the languages
- [x] A write to one translation passes without a word

## Notes

**Closed 2026-12-28, evidence:**

- #1: refused with the languages named, live: by both page tools on 11.16.1, by script on 11.17.1 and 11.18.0. Up to 11.15 `pg_patch_page` can't keep them (live on 11.12.6 and 11.15.0): warned before, and the calls that put them back are printed after. When it can't be told whether a script touched a language, Claude is told to look afterwards. Calls sent from a shell pass no checks. Evidence with SPB-317's, `facts-*` and `live5-*` to `live9-*`.
- #2: live on all three versions of the first run, and in tests: no word before the write; the check after it reports the changed words, as for any caption.
- Reviewed with SPB-317. Titles cut before this release: SPB-336.
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.
