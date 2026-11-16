---
name: next-task
description: Take the next task in a mendix-agentic workspace — the first item on the list the project keeps (filled by the project's own rules), or, for a project whose list is its Jira board, the top To Do ticket assigned to Josh — read it in full and start it at Gate 1; or, in list-mine mode, list every board ticket assigned to Josh by status. Read-only on every board. Use when Josh says "/next-task", "next task", "take the next task", "what's next on the list", "pick up the next one", "/next-ticket", "next ticket", "take my next ticket", "grab my next ticket", "what's my next Jira ticket", "pick up the next ticket", "/my-tickets", "my tickets", "jira board", "what am I assigned", "what's on my plate in Jira", or "what's the status of my tickets" in a Mendix workspace.
---

# Next task — take the top of the project's list, or list Josh's tickets

Two modes:

- **Take** (default): take the next task and start it at Gate 1 (steps 1 to 4). A project's list
  is either its own list file or its Jira board (the [Jira path](#jira-path)). "Next ticket" /
  `/next-ticket` means take, straight down the Jira path, whatever `nextTask.from` says.
- **List mine**: "my tickets", "what am I assigned", `/my-tickets`: list every board ticket assigned
  to Josh, by status ([List mine](#list-mine)). Nothing is taken.

Each project keeps its own list of what to do next, and its own rules for how that list is filled.
This skill only takes the top of it. The settings are in `.claude/mendix-project.json`:

| Setting | What it is |
| --- | --- |
| `nextTask.from` | `"list"` (default): the list file below. `"jira"`: the list is the project's Jira board, and this skill takes the top To Do ticket (the [Jira path](#jira-path)) |
| `nextTask.list` | the list file, relative to the workspace (default `docs/next-tasks.md`); its shape is `templates/next-tasks.md` in this skill |

## 1. Read the list

```
node "${CLAUDE_PLUGIN_ROOT}/skills/next-task/scripts/next-task.mjs"
```

It prints the list's items in order, the top one, the project's fill rules (every section of its rule
files headed `Next-task list`, at any heading level), and a `stop`:

- **`jira`**: say the `message` line, then follow the [Jira path](#jira-path) below.
- **`missing`** or **`empty`**: say the `message` in one line and stop. Don't make the list, and
  don't go looking for work elsewhere. (To start one, Josh copies the template; see the README.)
- **`parked`**: the top item is parked or on hold. Say the `message` and stop. Don't start it, and
  don't take the second item; Josh decides.
- **`no-project`** / **`error`**: say the `message` and stop.
- **none** (`stop: null`): carry on with `top`.

## 2. Follow the fill rules

`fillRules` is the project's own text on how its list is filled (for example "before taking one,
add every TT ticket assigned to Josh in To Do that isn't on the list yet, at the bottom"). Do what
it says before taking, then read the list again (step 1). Filling means writing **this list file
only**. Reading a board or another source to fill it is fine; changing anything there is not. No
fill rules: the list is kept by hand; take it as it stands.

## 3. Read it

The top item's `source` says where it is written up: a Jira key (read it with `getJiraIssue`,
comments included, connected as in [Connect to the board](#connect-to-the-board); read-only), a ticket file, a document.
Also look for anything the workspace already holds on it: a plan file (`work/plans/<id>.md`), a
handoff, memory, its indented detail lines in the list. A note anywhere that says it is **parked or
on hold** means: say that, and stop, as in step 1.

## 4. Start it

One line: id, title, source (a link for a Jira key: `https://<jira.site>/browse/<KEY>`). Then run
`mendix-agentic:gate-1-understand` on it.

## Connect to the board

The board comes from `jira` in `.claude/mendix-project.json`:

| Setting | What it is |
| --- | --- |
| `jira.site` | the site's hostname, e.g. `example.atlassian.net` |
| `jira.project` | the project key, the `<KEY>` in `<KEY>-123` |
| `jira.server` | the Atlassian MCP server's name in this workspace (default `"atlassian"`); its tools are `mcp__<server>__…`. Give each Jira site its own server name: Atlassian grants one site per sign-in, and a shared name made each workspace's sign-in replace the other's |
| `jira.cloudId` | optional; otherwise looked up from `jira.site` |
| `jira.todo` | optional JQL that picks the board's To Do column, e.g. `status = "To Do" AND sprint in openSprints()`; default `statusCategory = "To Do"` |

No `jira.site` or `jira.project`: say "this workspace has no ticket board set" in one line and stop.

- `cloudId`: `jira.cloudId`, else the `id` from `mcp__<server>__getAccessibleAtlassianResources`
  whose URL is `https://<jira.site>` (the hostname also works). Never reuse another site's id.
- Not signed in: call `mcp__<server>__authenticate` and stop with a `# Next Steps` asking Josh to
  finish the sign-in under an account that can see the site. A site missing from the accessible
  resources, or a call failing with `Cloud id: ... isn't explicitly granted by the user`, means
  the sign-in covers a different site: the same step, choosing this site on the consent screen.
  If it keeps happening, another workspace on a different site shares this server name; give
  this one its own `jira.server`.

## Jira path

For a project with `nextTask.from: "jira"`, or when Josh asks for his next ticket.

1. Connect (above).
2. `mcp__<server>__searchJiraIssuesUsingJql`:

   ```
   project = <jira.project> AND assignee = currentUser() AND (<jira.todo, or statusCategory = "To Do">) ORDER BY Rank ASC
   ```

   with `fields: ["summary", "status", "priority"]`, `maxResults: 50`. The default takes every
   not-started status, Backlog included. On a board whose To Do column is narrower (a Scrum board
   shows only the open sprint), the project sets `jira.todo` to match it.

   **The first result is the ticket.** Rank is the board's order, so "first" is what Josh put at
   the top. Don't re-sort by priority, age or your own judgment, and don't skip one that looks hard
   or dull. Nothing returned: say so in one line and stop. `currentUser()` is whoever signed the
   connector in; if the answer looks wrong, check with `mcp__<server>__atlassianUserInfo` and say who.
3. Read it: `mcp__<server>__getJiraIssue` on that key, with comments, as markdown, then step 3
   above (workspace notes; parked or on hold stops it; don't silently take the second ticket, ask).
4. Start it as in step 4 above: key, summary, link, then `mendix-agentic:gate-1-understand`.

## List mine

One query, one table, done. Connect (above), then `mcp__<server>__searchJiraIssuesUsingJql`:

```
project = <jira.project> AND assignee = currentUser() ORDER BY statusCategory ASC, status ASC, updated DESC
```

- Fields `summary`, `status`, `issuetype`, `priority`, `updated`.
- Page through every result (follow `nextPageToken` / `startAt` until none are left). "Every
  ticket" means every ticket, not the first page.
- An empty result: check with `mcp__<server>__atlassianUserInfo` who the connector is signed in as,
  and say so, rather than reporting "no tickets" for the wrong person.

Report in the chat, no file or page. One opening line: how many are assigned and how many aren't
done. Then one table per status, in workflow order (not started, in progress, done), with the count
in each heading. **Done** goes last; over 10, show the 10 most recently updated and say how many more.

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
  "take my next ticket".

## Never

- Re-sort the list or skip the top item, by priority, age, size or your own judgment. The first
  item is what the project put at the top.
- Move, reorder or remove an item when taking it, unless the project's fill rules say to. The list
  is the project's.
- Edit an outside board: no status change, assignment, comment or edit on a Jira ticket or any
  other tracker. Gate 6 is the only place the suite posts to a ticket.
- Start building. Taking a task enters it at Gate 1, like any other request.
