---
name: jira-board
description: List every Jira ticket on the WebCoQuote board (project JJ4784, board 72) that is assigned to Josh, with each ticket's current status, grouped by status. Read-only — never edits, transitions or comments. Use when the user says "/jira-board", "jira board", "what am I assigned", "my tickets", "what's on my plate in Jira", or "what's the status of my tickets".
---

# Jira board — my assigned tickets

Read-only. One query, one table, done. Never edit, transition, assign or comment on anything.

## 1. Connect

- Site `webcoindustries.atlassian.net`, project **`JJ4784`**, board 72.
- Call `mcp__atlassian-webco__getAccessibleAtlassianResources` and take the `id` of the resource whose
  URL is `https://webcoindustries.atlassian.net` as `cloudId` (the hostname also works). Never
  reuse another site's id.
- If the Atlassian tools say you are not authenticated, call `mcp__atlassian-webco__authenticate` and
  stop with a `# Next Steps` telling Josh to finish the OAuth sign-in (an account that can see
  this site), then re-run `/jira-board`.
- If the site is not in the accessible resources, or a call fails with `Cloud id: ... isn't
  explicitly granted by the user`, the Atlassian MCP's OAuth grant does not cover this site (it
  only lists the site chosen at sign-in). Stop with a `# Next Steps`: re-run
  `mcp__atlassian-webco__authenticate` and, on the consent screen, choose `webcoindustries`. This
  server is named `atlassian-webco` (not `atlassian`) so its sign-in is stored apart from Titan
  Time's: Atlassian grants one site per sign-in, and one shared name meant each workspace's
  sign-in replaced the other's (2026-10-20).

## 2. Query

`mcp__atlassian-webco__searchJiraIssuesUsingJql` with:

```
project = JJ4784 AND assignee = currentUser() ORDER BY statusCategory ASC, status ASC, updated DESC
```

- Ask for the fields `summary`, `status`, `issuetype`, `priority`, `updated`.
- Page through until every result is fetched (follow `nextPageToken` / `startAt` until no more) —
  "every ticket" means every ticket, not the first page.
- `currentUser()` is whoever authorised the Atlassian MCP. If it returns nothing, check with
  `mcp__atlassian-webco__atlassianUserInfo` who that is and say so, rather than reporting "no tickets"
  for the wrong person.

## 3. Report

Answer in chat (no file, no page). Group by status, in workflow order — not started → in
progress → done — with the count in each heading. **Done** goes last; if it holds more than 10,
show the 10 most recently updated and say how many more there are.

```
## To Do (3)
| Ticket | Summary | Type | Priority | Updated |
| --- | --- | --- | --- | --- |
| [JJ4784-123](https://webcoindustries.atlassian.net/browse/JJ4784-123) | ... | Story | Medium | 2026-10-09 |
```

- Use the status names exactly as Jira returns them; don't rename or merge them.
- Dates as `YYYY-MM-DD`.
- Open with one line: total assigned, and how many are not done.
- Nothing assigned → say so in one line.
- Don't add advice, next steps or offers to work a ticket unless Josh asks.
