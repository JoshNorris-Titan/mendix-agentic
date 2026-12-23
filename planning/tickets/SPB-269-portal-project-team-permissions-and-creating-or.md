---
id: SPB-269
title: portal-project — team, permissions, and creating or deleting a project
type: story
status: done
priority: P2
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-269 — portal-project — team, permissions, and creating or deleting a project

## Context

Lets Josh manage a project's people and access, and lets the starter create the Mendix project for a new app.

## Acceptance criteria

- [x] Lists the team with roles and environment permissions; adds, removes and changes members after Josh's yes
- [x] Changes environment permissions and the technical contact where Josh's role allows it, and otherwise says who can
- [x] Creates a project, with a free app environment if wanted, and the starter can use it
- [x] Deletes a project only after Josh types its name; the message says the repository goes too and it can't be undone
- [x] Create is proven on a throwaway project; the delete is planned there and waits for the name Josh types (SPB-287) on a throwaway project only
- [x] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Only the current Technical Contact or an Admin can change the technical contact. Permissions also need Manage Permissions.
- A project attached to a licensed node can't be deleted this way.
- Adding someone from another company sends an invitation.
- From SPB-265: the app lock needs a checkout, so creating a project needs its own rule. Deleting one needs Josh's typed confirmation on top of the permission box; the connection has none yet.

**Evidence (2026-12-23)**
- Real: `planning/reviews/spb-269-evidence/real-tries.txt`. Titan Time's team read; "SPB Portal Test" made in 5 seconds with a free app; a second create refused; the delete planned, nothing sent.
- Pretend Mendix: `portal-project.test.mjs`, 43 tests. Changes to people's access and the delete itself are only tried there: SPB-287. Josh approved this on 2026-12-23 (autonomous plan page, all recommended answers).
- Four reviews with no context, then the combined review of the release.

**Released** in mendix-agentic 3.4.0 (21f5d5dd, 2026-12-23). Whole suite run before it: 1,621 tests, 1,613 passed, 7 skipped, 1 failed and was fixed; what changed after it was run again and passed.
mendix-starter 3.1.0 went out with it.
