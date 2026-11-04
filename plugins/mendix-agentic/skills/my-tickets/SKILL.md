---
name: my-tickets
description: List every ticket on the project's board that is assigned to Josh, grouped by status, in a mendix-agentic workspace. Read-only — never edits, moves, assigns or comments. Use when Josh says "/my-tickets", "my tickets", "jira board", "what am I assigned", "what's on my plate in Jira", or "what's the status of my tickets".
---

# My tickets — read-only list by status

One query, one table, done. Never edit, move, assign or comment on anything.

## 1. Connect

The board and the connector come from `jira` in `.claude/mendix-project.json` (`site`, `project`,
`server`, optional `cloudId`), and the connection works exactly as in
`mendix-agentic:next-ticket` step 1. No board set: say so in one line and stop.

## 2. Query

`mcp__<server>__searchJiraIssuesUsingJql`:

```
project = <jira.project> AND assignee = currentUser() ORDER BY statusCategory ASC, status ASC, updated DESC
```

- Fields `summary`, `status`, `issuetype`, `priority`, `updated`.
- Page through every result (follow `nextPageToken` / `startAt` until none are left). "Every
  ticket" means every ticket, not the first page.
- An empty result: check with `mcp__<server>__atlassianUserInfo` who the connector is signed in as,
  and say so, rather than reporting "no tickets" for the wrong person.

## 3. Report

In the chat, no file or page. One opening line: how many are assigned and how many aren't done.
Then one table per status, in workflow order (not started, in progress, done), with the count in
each heading. **Done** goes last; over 10, show the 10 most recently updated and say how many more.

```
## To Do (3)
| Ticket | Summary | Type | Priority | Updated |
| --- | --- | --- | --- | --- |
| [TT-123](https://<jira.site>/browse/TT-123) | ... | Story | Medium | 2026-10-09 |
```

- Status names exactly as Jira returns them; don't rename or merge them.
- Dates as `YYYY-MM-DD`.
- Nothing assigned: one line.
- No advice, next steps or offers to work a ticket unless Josh asks. To take the top one, he says
  "take my next ticket" (`next-ticket`).
