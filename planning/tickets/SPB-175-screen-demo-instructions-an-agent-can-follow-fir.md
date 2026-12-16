---
id: SPB-175
title: screen-demo — instructions an agent can follow first time
type: chore
status: done
priority: P2
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---



# SPB-175 — screen-demo — instructions an agent can follow first time

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. The tutorial example clicks Submit on dev; there is no before/after recipe or gate for recording the before; examples lack the import line; no help for NO-PASSWORD; the look-only word list is cut short; no per-action time cost so the 60 s budget is found by trial; the contact-sheet description is wrong; probe guidance is thin; the README still calls screen-demo proof-only; deployment-summary's folder name is not kebab-case, says re-encoding is impossible and its example spec names .webm; review pages drop the .vtt; the CHANGELOG says the release video is linked; the settings reader misses the deployed sign-in fields.

## Acceptance criteria

- [x] Every example in SKILL.md and writing-a-demo.md runs as written, shown by a test that extracts and syntax-checks them, and none saves on dev
- [x] writing-a-demo.md has a before/after recipe, NO-PASSWORD help, the full look-only list, a per-action time-cost table and fuller probe guidance
- [x] README and deployment-summary are corrected: proof-only wording, kebab-case folder, re-encoding, example spec names .mp4 (replaces SPB-166 third criterion)
- [x] Review pages carry the .vtt next to each video and the settings reader reads the deployed sign-in fields, shown by tests
- [x] The plugin's tests pass

## Notes

Evidence (2026-12-15; full plugin suite node --test plugins/mendix-agentic/test/*.test.mjs: 901 tests, 895 pass, 0 fail, 6 usual skips):
- test/screen-demo-docs.test.mjs: every js example in SKILL.md and writing-a-demo.md parses (node --check), starts with the one import line, calls only real helpers, has no password literal, and on deployed targets no click/ok/type/pick/radio argument reads as a change; the Look only section lists every word. Against the old docs 2 of 3 failed (7 examples without import; writing-a-demo line 106 clicked btnSubmit on deployed); now 3/3.
- writing-a-demo.md: before/after recipe, NO-PASSWORD help (never ask in chat), full look-only list, per-action time-cost table (about 8 steps in 60 s), fuller probing, consistent import path. The tutorial example runs on the local app.
- README: screen-demo described as proof, demos, tutorials, reels and before/after; settings rows for screenDemo.deployed.production, .environment, screenDemo.capture, screenDemo.mustNotAppear. deployment-summary folder was already kebab-case; its folder placeholder and Desktop folder now say kebab-case; re-encoding text rewritten; examples/spec.json names .mp4; CHANGELOG 2.33.0 release-video claim corrected.
- Review pages carry the .vtt: lib/video-subtitles.mjs used by autonomous page.mjs (demo.vtt plus a track) and deployment-summary build-page.mjs (data: track); serve.mjs serves text/vtt. lib/settings.mjs knows the deployed sign-in fields, deployed.production, deployed.environment, capture, mustNotAppear. Tests test/video-subtitles.test.mjs and a settings.test.mjs case fail on c2c6169's code.
- The look-only text covers the SPB-185 guard and its limit.

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
