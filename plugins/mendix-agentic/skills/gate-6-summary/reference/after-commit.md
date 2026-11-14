# After the commit: what changed for a ticket

For "what changed for <KEY>-<n>" once the work is committed. The model's units under
`mprcontents/` are binary, so a raw `git diff` says nothing: rebuild each changed element's
**before** and **after** and narrate the difference in the shape of `block-shape.md`.

Everything here is read-only. **Never run a writing `mxcli` command while the app's `.mpr.lock` is
present** (Studio Pro has it open). `DESCRIBE`, catalog queries and the strings diffs below only
read, and they run against worktree copies anyway.

## Settings

From `.claude/mendix-project.json`, through the suite's reader (each prints JSON):

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" mprPath            # the app file (null: none found, ask)
node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" jira.project       # the ticket key prefix
node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" commits.ticketKey  # false: messages carry no key
node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" identity.modules   # the project's own modules
node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" naming.rules       # "starter" = rules/naming.json, or a workspace file
```

`APP` below is the app file's path relative to the repository root; quote it everywhere (paths
often hold spaces). Flow prefixes come from the
naming rules' `requirePrefix` for flows; with no naming rules, use the prefixes the module's
existing flows show.

## 1. Find the commits

Every git command here runs **in the checkout** (`node ${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs checkoutDir`), not the workspace, which is often another repository or none: `cd` there first.

```bash
git log --all --oneline -i --grep="<KEY>-<n>"
```

One commit or several; note the earliest and the latest. If nothing matches, widen to the bare
number and confirm each candidate. With `commits.ticketKey: false` the messages carry no key:
ask Josh for the commits or a date range, never guess.

## 2. What each commit touched

```bash
git show --name-status <commit>
```

`A` is a new element, `M` changed, `D` deleted. Each `mprcontents/**/<uuid>.mxunit` is one
element. Note non-unit changes (security, the `.mpr` itself) too.

## 3. Classify each unit

```bash
git show <commit>:"$U" | tr -c '[:print:]' '\n' \
  | grep -oE 'Microflows\$[A-Za-z]+|Forms\$[A-Za-z]+|DomainModels\$[A-Za-z]+|Enumerations\$[A-Za-z]+' \
  | sort | uniq -c | sort -rn | head
```

Mostly `Microflows$` is a flow, `Forms$` a page, `DomainModels$` / `Enumerations$` the rest.
(Use the parent commit for a `D` unit.)

**Its name.** A flow's own name appears bare; calls to other flows are module-qualified. Grep the
unit's strings for the naming prefixes (`ACT_|SUB_|DS_|...`). A page: match the unit's
distinctive strings against `mxcli -p "<tree>/$APP" -c "SELECT Name FROM CATALOG.PAGES"` and
confirm by its grids and entities. **If a unit can't be resolved to a name, say so in the summary.**

## 4. Before and after worktrees

```bash
SP="<scratchpad>"
OLD=<earliest>^    # the state before the ticket
NEW=<latest>
git worktree add --detach "$SP/wt_old" "$OLD"
git worktree add --detach "$SP/wt_new" "$NEW"
```

`earliest^ .. latest` is the ticket's net change. If unrelated commits in between touched the same
units, diff each ticket commit against its own parent instead and combine the results.

**Microflows**, `DESCRIBE` in each tree, for each flow in the project's modules:

```bash
mxcli -p "$SP/wt_old/$APP" -c "DESCRIBE MICROFLOW <Module>.ACT_<Name>"
mxcli -p "$SP/wt_new/$APP" -c "DESCRIBE MICROFLOW <Module>.ACT_<Name>"
```

"Not found" before means `ADDED NEW MICROFLOW`; not found after means `REMOVED`.
**Caution:** `DESCRIBE` can misrender a flow holding `@excluded` activities (reordered or
inverted). When it does and the difference looks structurally odd, check against the strings diff
before calling it a change.

**Pages**, a strings diff of the unit, read past the coordinate noise:

```bash
git show "$OLD":"$U" | tr -c '[:print:]' '\n' | grep -E '.{3,}' > "$SP/pg.old.txt"
git show "$NEW":"$U" | tr -c '[:print:]' '\n' | grep -E '.{3,}' > "$SP/pg.new.txt"
diff -u "$SP/pg.old.txt" "$SP/pg.new.txt" | grep -E '^[+-]' | grep -vE '^[+-]{3}' \
  | grep -vE '^[+-][^A-Za-z0-9]*$' | head -150
```

`Forms$GridSortItem` with an attribute and `SortOrder` is a sort; a new `Forms$TextBox`,
`Forms$DataGrid` or `Forms$ActionButton` is a widget added; a changed visibility condition is
visibility logic. Count a marker in each version to tell "item added" from "whole widget added".
A new page (`A`) gets a `NEW PAGE` block.

**Entities, enumerations and security**, each on its own, with the read-only command in each tree
(`DESCRIBE ENTITY`, `DESCRIBE ENUMERATION`, `SHOW ACCESS ...`, `SELECT ... FROM CATALOG.*`).

## 5. Clean up

Always, even when a step failed:

```bash
git worktree remove --force "$SP/wt_old"; git worktree remove --force "$SP/wt_new"; git worktree prune
```

## 6. Write it up

The blocks from `block-shape.md`: the *why* from the ticket (read it on the ticket system when
one is set) and the surrounding logic, most important first, leftovers flagged after the blocks,
any unresolved unit named as such.
