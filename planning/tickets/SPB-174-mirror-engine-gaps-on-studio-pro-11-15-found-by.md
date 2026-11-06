---
id: SPB-174
title: "Mirror engine gaps on Studio Pro 11.15 found by the suite's moved tests"
type: bug
status: in-review
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-174 — Mirror engine gaps on Studio Pro 11.15 found by the suite's moved tests

## Context

Found by SPB-164 on the Ameristar proof copy (11.15.0); each makes a suite test NOT RUN there, naming the gap: (1) src/components/caption.ts throws for a caption with a fallback text, so Main.Order_FinalExam_Details can't be interpreted; (2) src/layouts/PopupWindow.tsx renders a bare h4 where 11.15's Modal title is h4 role=heading aria-level=2; (3) src/app/checkout-copy.ts MIRROR_COPY_PATHS copies only deployment/web/rollup.config.mjs for the build's Mendix version, which an 11.15 build lacks (the version is in deployment/web/dist/chunks or deployment/variables.gradle), so a shot of a temporary copy is refused as a version mismatch. Done when each is fixed and the matching suite tests run on Ameristar.

## Acceptance criteria

- [x] A caption with a fallback text renders (the client's behaviour: fallback when the caption is unavailable), on both render paths
- [x] The popup title carries role=heading aria-level=2 on 11.15+
- [x] A temporary checkout copy keeps the build's Mendix version on 11.15 (and on 11.12 builds without rollup.config.mjs)
- [x] The matching suite tests run and pass on Ameristar

## Notes

Evidence 2026-11-05: merged 6910afa (45879bb, 89893b5, review fix 01ed9b1). Main.Order_FinalExam_Details shoots clean on the Ameristar proof copy; popup goldens 7 previously not run now pass; copy-version test added; blast-reach layout-widget fix. Also merged: a list over an association with no start variable follows the enclosing object (5e64b69). Ameristar copy quick check: 961 passed, 82 not run, 0 fail (planning/reviews/spb-135-evidence/am-check-after-review.txt). Fresh-context review: met; caption paths made to agree.
