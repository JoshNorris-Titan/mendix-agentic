---
id: SPB-171
title: screen-demo — name checks and masks run only on production, and production is recognised reliably
type: story
status: done
priority: P1
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---



# SPB-171 — screen-demo — name checks and masks run only on production, and production is recognised reliably

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. Today the ON SCREEN name check runs everywhere and only warns, production is matched by exact name only (app-prod-eu counts as test), masks miss the tab overlay, editable inputs, text areas, placeholders, tooltips, alt text and the page title, and project masks also change proof and Gate 5 evidence. If the cut fails, the uncut video still becomes the MP4.

## Acceptance criteria

- [x] Production is recognised by the project setting plus name patterns (prod, production, live) in the URL or environment name, shown by unit tests including app-prod-eu
- [x] On a non-production target no name check runs and no name warning is printed, shown by a test
- [x] On production a project mustNotAppear list is checked over page text, input values, attributes and the title; any match fails the run and no MP4 is made, shown by a fixture test
- [x] Masks also cover the tab overlay, input values, placeholders, title, aria-label and alt text, shown by a fixture test (replaces SPB-166 first criterion)
- [x] Masks apply to the tutorial and demo kinds only, never proof, shown by a test
- [x] If the sign-in cut fails, no MP4 is made and the run says why, shown by a test

## Notes

Evidence (2026-12-15, 57/57 twice):
- isProduction() (lib/env.mjs): the project setting, or prod/production/prd/live as a whole part of the environment name or address, or <app>.mendixcloud.com. Unit test includes app-prod-eu.
- Production is refused unless screenDemo.deployed.production is true; when allowed it is always look only and is the only place name checks run.
- Non-production: no name scan and no ON SCREEN/mustNotAppear output (tutorial test and look-only test assert none).
- Production: screenDemo.mustNotAppear (text or /regex/) checked over text, input values, title/placeholder/aria-label/alt and page title after every settle; a match fails the run with no MP4. Test "production: mustNotAppear is checked over...".
- Masks cover the drawn tab, input/textarea values (not the field being typed in, never passwords), placeholders, titles, aria, alt and page title, including no-reload page changes; demo and tutorial only, never proof. Test "masks cover the drawn tab, input values...". Masks stay on every target: they are the author's dressing, not a check.
- Failed sign-in cut: NOT CUT plus "NO MP4: the sign-in could not be cut out" and no .mp4. Test "the sign-in cut fails: no MP4 is made...".

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
