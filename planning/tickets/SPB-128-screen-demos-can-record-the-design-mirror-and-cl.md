---
id: SPB-128
title: Screen demos can record the design mirror and cloud dev, chosen by a setting
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-112]
requested_by: 
---

# SPB-128 — Screen demos can record the design mirror and cloud dev, chosen by a setting

## Context

Split from SPB-112's sort (reviews/spb-112-sort.html, rows sd1-sd3, sd5, sd7, dp4). Titan Time and WebCoQuote both record the design mirror, not the real app; only Titan records cloud dev. The suite's screen-demo records only the local app. Needs a target setting (app default, mirror, dev), the mirror proofs (right mirror, sign-in through the address, hide its bar, stop a server it started), merged mirror-limit captions, a dev target with address and sign-in fields as settings, asking before recording the real app when the target is mirror, and Titan's browser-tab overlay as a helper.

## Acceptance criteria

- [ ] A project setting picks what screen-demo records: the local app (the default), the design mirror, or cloud dev; it is read through the suite's settings reader and listed in the README
- [ ] Mirror target: it records this project's own mirror (checked, not just any server on the port), signs in through the address, hides the mirror's own bar, stops a mirror server it started, and its captions say what the mirror can't show (Titan Time's and WebCoQuote's limit captions merged)
- [ ] With the mirror as the target, it asks before recording the real app instead
- [ ] Dev target: the address and the sign-in fields come from settings, and it records cloud dev read-only
- [ ] Titan Time's browser-tab overlay is a helper any target can use
- [ ] The mirror hand-off (Gate 3) can carry a captioned mirror demo video (SPB-104 m6, moved here)
- [ ] Shown working on a proof copy's mirror, and on Titan Time's cloud dev with Josh's go, with the evidence in Notes; released as a suite version

## Notes

Groomed (2026-11-04, after SPB-163): criteria written from the Context and SPB-104's note on m6.

Started 2026-11-04. Gate 1 page: `reviews/spb-128-gate-1.html`, waiting for approval.

**Gate 1 approved 2026-11-04** (`reviews/spb-128-gate-1.html`), all recommendations: (1) on dev the recorder refuses change buttons except for test accounts listed in settings; (2) on a mirror-target project the end-of-review recording is skipped with one line, the hand-off video stands, and the dev video comes from cloud-dev-proof; (3) go for a look-only proof on Titan Time cloud dev with the manual accounts.
