---
id: SPB-133
title: "The mirror page's 'Open it in the mirror' links lead nowhere during the approval wait"
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-133 — The mirror page's 'Open it in the mirror' links lead nowhere during the approval wait

## Context

Found by the SPB-113 review (2026-11-03). The Phase B mirror page renders each page's link as cfg.links.mirror + the page's dev-server path (autonomous/scripts/page.mjs), but config.mjs never sets links.mirror, so the link reads 'undefined/...'. Since SPB-113 (1.8.1) a dev server the session started is also stopped when Phase B ends, so nothing would serve the link during the approval wait anyway. Decide whether the mirror page needs live links (the screenshots may be enough): either drop the link, or have run.mjs/serve.mjs serve the mirror's build during the wait and set links.mirror.

## Acceptance criteria

- [ ] 

## Notes
