---
id: SPB-269
title: portal-project — team, permissions, and creating or deleting a project
type: story
status: in-progress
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

- [ ] Lists the team with roles and environment permissions; adds, removes and changes members after Josh's yes
- [ ] Changes environment permissions and the technical contact where Josh's role allows it, and otherwise says who can
- [ ] Creates a project, with a free app environment if wanted, and the starter can use it
- [ ] Deletes a project only after Josh types its name; the message says the repository goes too and it can't be undone
- [ ] Create and delete are proven on a throwaway project only
- [ ] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Only the current Technical Contact or an Admin can change the technical contact. Permissions also need Manage Permissions.
- A project attached to a licensed node can't be deleted this way.
- Adding someone from another company sends an invitation.
- From SPB-265: the app lock needs a checkout, so creating a project needs its own rule. Deleting one needs Josh's typed confirmation on top of the permission box; the connection has none yet.
