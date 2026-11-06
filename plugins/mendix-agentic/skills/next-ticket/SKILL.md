---
name: next-ticket
description: Take Josh's next ticket in a mendix-agentic workspace — the first ticket assigned to him in the project's To Do column, in board order — read it in full and start it at Gate 1. Read-only on the board. Use when Josh says "/next-ticket", "next ticket", "take my next ticket", "grab my next ticket", "what's my next Jira ticket", or "pick up the next ticket".
---

# Next ticket — take the top To Do ticket

The board comes from `jira` in `.claude/mendix-project.json`:

| Setting | What it is |
| --- | --- |
| `jira.site` | the site's hostname, e.g. `example.atlassian.net` |
| `jira.project` | the project key, the `<KEY>` in `<KEY>-123` |
| `jira.server` | the Atlassian MCP server's name in this workspace (default `"atlassian"`); its tools are `mcp__<server>__…`. Give each Jira site its own server name: Atlassian grants one site per sign-in, and a shared name made each workspace's sign-in replace the other's |
| `jira.cloudId` | optional; otherwise looked up from `jira.site` |
| `jira.todo` | optional JQL that picks the board's To Do column, e.g. `status = "To Do" AND sprint in openSprints()`; default `statusCategory = "To Do"` |

No `jira.site` or `jira.project`: say "this workspace has no ticket board set" in one line and stop.

`next-task` hands over to this skill when the project's list is its board (`nextTask.from: "jira"`);
a project that keeps its own list file uses `next-task` instead.

## 1. Connect

- `cloudId`: `jira.cloudId`, else the `id` from `mcp__<server>__getAccessibleAtlassianResources`
  whose URL is `https://<jira.site>` (the hostname also works). Never reuse another site's id.
- Not signed in: call `mcp__<server>__authenticate` and stop with a `# Next Steps` asking Josh to
  finish the sign-in under an account that can see the site. A site missing from the accessible
  resources, or a call failing with `Cloud id: ... isn't explicitly granted by the user`, means
  the sign-in covers a different site: the same step, choosing this site on the consent screen.
  If it keeps happening, another workspace on a different site shares this server name; give
  this one its own `jira.server`.

## 2. Find it

`mcp__<server>__searchJiraIssuesUsingJql`:

```
project = <jira.project> AND assignee = currentUser() AND (<jira.todo, or statusCategory = "To Do">) ORDER BY Rank ASC
```

with `fields: ["summary", "status", "priority"]`, `maxResults: 50`. The default takes every
not-started status, Backlog included. On a board whose To Do column is narrower (a Scrum board
shows only the open sprint), the project sets `jira.todo` to match it.

**The first result is the ticket.** Rank is the board's order, so "first" is what Josh put at the
top. Don't re-sort by priority, age or your own judgment, and don't skip one that looks hard or
dull. Nothing returned: say so in one line and stop. `currentUser()` is whoever signed the
connector in; if the answer looks wrong, check with `mcp__<server>__atlassianUserInfo` and say who.

## 3. Read it

`mcp__<server>__getJiraIssue` on that key, with comments, as markdown. Also look for anything the
workspace already holds on it: a plan file (`work/plans/<KEY>.md`), a handoff, memory. A note that
says it is **parked or on hold** means: say that, and stop. Don't start it, and don't silently take
the second ticket; ask.

## 4. Start it

One line: key, summary, link (`https://<jira.site>/browse/<KEY>`). Then run
`mendix-agentic:gate-1-understand` on it.

## Never

- Move the ticket to another status, assign it, comment on it or edit it. Those are outward-facing;
  Josh moves his own board. Gate 7 is the only place the suite posts to a ticket.
- Start building. Taking a ticket enters it at Gate 1, like any other request.
