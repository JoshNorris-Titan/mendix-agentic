---
id: SPB-263
title: Skills for everything a token can do in the Mendix Portal
type: epic
status: backlog
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-263 — Skills for everything a token can do in the Mendix Portal

## Context

Josh is giving a project a Mendix personal access token (PAT) and wants skills for everything it can do in the Portal. Today's cloud skills only read. Plan: `planning/reviews/pat-skills-plan.html`. API facts there come from Mendix's docs source, read 2026-12-22; nothing was called with a token.

**Decided by Josh, 2026-12-22:**
- Titan Time goes first.
- **One general token for all his projects** (changed later the same day; it was one token per project): the one already saved as `MENDIX_PAT`. The suite still locks each session to its own project's app. The lock stops mistakes only: a PAT works on every app its owner can open, and doesn't expire.
- Claude asks before every Production change, anything that destroys data, and any change to people's access. Other changes run when he asks for them.
- Deleting a project and deactivating a user are both included, each with its own typed confirmation.
- He is **not a Mendix Admin**. Mendix lets only Admins deactivate users, so that action can't work with his token and has no ticket.

## Acceptance criteria

- [ ] Every ticket in this epic is done, or cancelled with a reason
- [ ] Titan Time can deploy, change settings, handle backups and manage its team from a session, stopping only where the decisions above say

## Notes

- Rules for every ticket: skills run only actions on the shared connection's fixed list; a risky action prints the exact change and only that change can then run; a backup comes before a Production deploy, a restore or emptying an environment; the result is read back; changes are logged without secret values; hands-off runs stay read-only.
- Our own connection, not Mendix's hosted MCP server: that one can't upload packages, allows 60 requests a minute and has none of these stops.
- Dropped because they need a Mendix Admin: deactivating users, looking up user IDs, Maia limits, company certificates, changing project categories. **Trigger to revisit:** Josh becomes a Mendix Admin.
- Not planned until a project uses them: Mendix on Kubernetes, Private Mendix Platform, Agent Registry (private beta).
- SPB-191, SPB-192 and the role names (SPB-247 to SPB-251) change some of the same suite files, so don't run this alongside them. Josh hasn't said whether this goes before or after the role names.
- Order: SPB-264 → SPB-265 → SPB-266 → SPB-267 → SPB-268 → SPB-269; then SPB-270, SPB-271 and SPB-272 as wanted.
- **Production is already open to the token (read 2026-12-22):** on Titan Time, Josh's account has API access, deploy, backup and permission-management rights on Development, Acceptance and Production. Mendix's default Production lock is therefore off, and the suite's own stops are the only ones.
