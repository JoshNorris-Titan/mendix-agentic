---
id: SPB-318
title: A page title set whole is warned about before its other languages are lost
type: task
status: in-progress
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

- [ ] A write that would drop a translation is refused or warned about before it is sent, naming the languages
- [ ] A write to one translation passes without a word

## Notes
