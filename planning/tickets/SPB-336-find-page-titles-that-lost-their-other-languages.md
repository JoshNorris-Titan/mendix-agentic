---
id: SPB-336
title: Find page titles that lost their other languages on 11.12 to 11.15
type: task
status: cancelled
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-336 — Find page titles that lost their other languages on 11.12 to 11.15

## Context

Found by SPB-318, live on 11.12.6 and 11.15.0: any pg_patch_page there, even one on a widget's class, leaves the page title in en_US only. Suite 3.8.0 warns and gives the calls that put the languages back, but doesn't find titles that were cut before. Only an app with more than one language can be affected. Titan Time (11.12.6), Ameristar and Talon (11.15.0) are on those versions; whether they have a second language wasn't looked at. First step: read each app's languages.

## Acceptance criteria

- [ ] For each project that has been on 11.12 to 11.15, it is known whether its app has more than one language
- [ ] Where it has, the page titles that lack a language are listed for Josh, against git history
- [ ] Titles are put back only in what Josh picks from that list

## Notes

**Cancelled 2026-12-29 by Josh.** Titan Time, Ameristar and Talon are all English only, so no title had another language to lose. This is from Josh; the apps' language settings were not read.
