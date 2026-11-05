---
id: SPB-128
title: Screen demos can record the design mirror and cloud dev, chosen by a setting
type: story
status: done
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

- [x] A project setting picks what screen-demo records: the local app (the default), the design mirror, or cloud dev; it is read through the suite's settings reader and listed in the README
- [x] Mirror target: it records this project's own mirror (checked, not just any server on the port), signs in through the address, hides the mirror's own bar, stops a mirror server it started, and its captions say what the mirror can't show (Titan Time's and WebCoQuote's limit captions merged)
- [x] With the mirror as the target, it asks before recording the real app instead
- [x] Dev target: the address and the sign-in fields come from settings, and it records cloud dev read-only
- [x] Titan Time's browser-tab overlay is a helper any target can use
- [x] The mirror hand-off (Gate 3) can carry a captioned mirror demo video (SPB-104 m6, moved here)
- [x] Shown working on a proof copy's mirror, and on Titan Time's cloud dev with Josh's go, with the evidence in Notes; released as a suite version

## Notes

Groomed (2026-11-04, after SPB-163): criteria written from the Context and SPB-104's note on m6.

Started 2026-11-04. Gate 1 page: `reviews/spb-128-gate-1.html`, waiting for approval.

**Gate 1 approved 2026-11-04** (`reviews/spb-128-gate-1.html`), all recommendations: (1) on dev the recorder refuses change buttons except for test accounts listed in settings; (2) on a mirror-target project the end-of-review recording is skipped with one line, the hand-off video stands, and the dev video comes from cloud-dev-proof; (3) go for a look-only proof on Titan Time cloud dev with the manual accounts.

**Evidence (2026-11-04), suite 1.13.0:**
- Setting (criterion 1): `screenDemo.target` ("app" default, "mirror", "dev") plus `mirrorPort` and `screenDemo.dev.*` in `lib/settings.mjs`, read by `screen-demo/scripts/lib/env.mjs` through the shared reader; listed in the README. Tests: `test/settings.test.mjs` (defaults, a bad target falls back to app with a problem line).
- Mirror (2, 3): `reviews/spb-128-evidence/mirror-run.txt`, run on wq-proof (`screenDemo.target: "mirror"`, port 5180, nothing running there first): it started wq-proof's mirror, checked its provenance, recorded with the bar hidden (`bar visible: false`), and the port was dead afterwards (`000`). Wrong mirror, not a mirror, and ASK-FIRST: `test/screen-demo.test.mjs`. Captions: `screen-demo/reference/mirror-limits.md`. Video and contact sheet (private): `Desktop\artifacts\recordings\webcoquote-proof\spb-128\`.
- Dev (4): `reviews/spb-128-evidence/dev-run.txt`, Titan Time cloud dev with Josh's go, settings from a proof-only folder (`dev-proof-settings.json`; Titan Time's own files untouched): signed in as manual_consultant through Titan's own sign-in fields, signed out at the end; the look-only check refused "Forgot password?" live on the sign-in page. Production and custom domains refused: tests. Video and contact sheet (private): `Desktop\artifacts\recordings\titan-time\spb-128\`.
- Tab overlay (5): `d.tab()`, used in both videos (tab title moves from "Login" to "Consultant Dashboard" on dev).
- Gate 3 (6): `gate-3-mirror` hand-off lists the mirror demo video; Gate 2, 5, 6 and `cloud-dev-proof` updated to match.
- Tests (7): `reviews/spb-128-evidence/suite-tests.txt`, 223/223. Released as 1.13.0 (plugin.json, CHANGELOG).
- Review: a fresh reviewer found 11 issues; fixed the look-only gaps (icon buttons, widget names, more words, question boxes), the production check (custom domains, no subdomain set), the bar hiding (by the host's id, from the first frame), servers left running (setup guarded, stop on exit, finish always stops), Gate 5/6 wording for dev and skipped Gate 3, and fetch timeouts. Not changed, by design: `askedFirst` is the caller's word; `type`/`pick`/`radio`/`dbl` and `d.page` aren't checked (documented as a seatbelt, not a sandbox); `go()` on dev; mirror `settle` after in-page clicks.
- Found on the way: SPB-168 (tt-proof's mirror settings lost their backslashes).

Evidence page: `reviews/spb-128-evidence.html`, waiting for approval.

**Approved by Josh 2026-11-04** on `reviews/spb-128-evidence.html` (approved, close it).
