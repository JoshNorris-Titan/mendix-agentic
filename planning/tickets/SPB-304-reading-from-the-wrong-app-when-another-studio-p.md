---
id: SPB-304
title: Reading from the wrong app when another Studio Pro holds the port
type: bug
status: done
priority: P2
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-304 — Reading from the wrong app when another Studio Pro holds the port

## Context

SPB-260 closed the write side: a launch on a taken port is refused, and a session's write to another app is refused. Reads aren't checked. When Studio Pro is opened by hand on a taken port (it may then pick another one itself, says Mendix's 11.13.0 note), a session reads the other app's model without being told. The launcher's port check also looks at IPv4 only.

## Acceptance criteria

- [x] A session whose connection answers for another app is told so before it relies on a read, on 11.12 and on 11.13 or later
- [x] The port check also sees a listener on IPv6
- [x] Tested with two apps; an ordinary session isn't slowed noticeably

## Notes
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed. Evidence in `planning/reviews/spb-304-evidence/` unless another place is named.
  - #1: two apps on one port: the second app's session is refused and told where its own Studio Pro is, the first never (`two-apps-11.12.7-11.13.0.txt`; also 11.12.8 and 11.17.0).
  - #2: the launcher's port check sees an IPv6-only listener; tests in `tests-after-review.txt`.
  - #3: time per read in `time-per-read-final.txt`; a proven answer is kept for a minute. The reviewers' probes were rerun on the merged code.
