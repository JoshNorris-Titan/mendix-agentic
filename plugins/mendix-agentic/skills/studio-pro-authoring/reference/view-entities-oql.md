# View entities and OQL

Read this when a page or flow needs data from another module, a sort or filter across an
association, or a summary (counts, totals) that would otherwise be computed in a loop.
Mechanics: read Studio Pro's `oql-select` skill first (`read_file /skills/oql-select/SKILL.md`)
for OQL syntax, functions, joins and operators. This chapter covers how a view entity is wired
over MCP, when the starter uses one, and the security consequence.

## Before the first view entity: OQL v2 must be on

View entities need OQL version 2. It is a runtime setting:
`Settings$ProjectSettings` (project-level, omit `documentName`) → the `Settings$RuntimeSettings`
part → `useOQLVersion2`. Its schema default is `false`. Read it; if it is false, turning it on
is a project-wide change: put it in the plan, then set it and run the error check on the whole
app (`ped_check_errors` with no filters where it takes `filters`; where it takes `documents`, `mx check` on the saved model through
`scripts/mx-check.mjs`, not a sweep of every document; with `lisp_run_script`, `(check-errors)` with neither filter;
`expressions-and-errors.md`, *The whole-app check by mx check*), because OQL v2 can change how existing OQL behaves.

## When the starter uses a view entity

- **Cross-module data on a page.** Pages use only their own module's data (except Core's account
  and configuration). When a screen in module A must show module B's data, create a view entity
  in module A whose OQL reads B. The page then uses A's entity.
- **Sorting or filtering across an association.** A grid cannot sort on an associated entity's
  attribute; a view entity flattens it into a column it can sort and index-filter.
- **Summaries.** Counts and totals per parent, instead of a calculated attribute (never used) or
  a retrieve-and-loop in a flow.
- **Export shapes.** A flat read model that matches an export mapping (see `integrations.md`).

Do not use one to dodge an access rule. See the security section below.

## Wiring over MCP (two documents)

1. `ped_find_document` for `DomainModels$ViewEntitySourceDocument` in the module, then create
   it. Its constructor takes only the name; the OQL is set afterwards:
   ```json
   {"documents": [{"documentType": "DomainModels$ViewEntitySourceDocument", "moduleName": "Main",
     "documentName": "OrderSummaryQuery",
     "documentContent": {"$Type": "DomainModels$ViewEntitySourceDocument"}}]}
   ```
   then `ped_update_document` on `Main.OrderSummaryQuery`, `set` `/oql` to the query.
2. Add the entity to the module's domain model with
   `"source": {"$Type": "DomainModels$OqlViewEntitySource", "sourceDocument": "Main.OrderSummaryQuery"}`.
   Its attributes carry `DomainModels$OqlViewValue` values that point at the query's columns.
3. Error-check both documents. Then read the entity back and confirm each attribute maps to the
   column you meant.

Not yet proven on 11.15: whether Studio Pro creates the attributes from the OQL by itself or
they must be added with `OqlViewValue` references. Read the entity after step 2 before adding
anything by hand. Record what you find in `tested-limits.md`.

## OQL rules that bite in a view entity

- Every selected column has an alias, and the alias is the attribute name.
- Select the source's `ID` when pages need to open the underlying object.
- No `ORDER BY` without `LIMIT` (`CE0174`); normally no `ORDER BY` at all. The page sorts.
- Division is `:`, not `/`. Inequality is `!=`.
- Enumerations compare by value key: `o.Status = 'Open'`, not the caption or a qualified name.
- Association paths use `/`: `o/Main.Order_Customer/Main.Customer`. Compare an association to
  an object's `ID`, not to a bare alias.
- `[%CurrentObject%]` is not available in OQL. `'[%CurrentUser%]'` is.
- Aggregates need every non-aggregated column in `GROUP BY`.

## Security: a view entity is its own boundary

Access rules on a view entity **replace** the source entities' rules for anyone reading through
it. The query runs over all rows of the sources; the source entities' row constraints do not
apply. So:

- Give the view entity its own access rules, row-constrained like any other (see `security.md`):
  include the column the constraint needs (for example the owning account's ID or an association
  carried through) in the select.
- Expose only the columns the screen needs. A view entity that selects a sensitive attribute
  makes it readable to every role with a rule on the view.
- The reviewer checks the view's rules against the strictest rule on each source entity. If the
  view is looser, that is a finding.

## Performance

The OQL runs on every read. Filter early in `WHERE`, keep joins on indexed associations, and
check that the source entities have the indexes their size calls for (see `domain-model.md`).
