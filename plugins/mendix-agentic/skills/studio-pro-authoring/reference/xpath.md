# XPath constraints

Read this when writing an XPath constraint for a retrieve, a page data source or an entity access
rule. Mechanics: read Studio Pro's `microflow-xpath` skill first
(`read_file /skills/microflow-xpath/SKILL.md`): operators, functions, tokens and syntax are there.
This chapter adds where XPath goes over MCP, the starter's rules, and the mistakes that cost time.

## Where it lives

| Place | Property | Notes |
|---|---|---|
| Retrieve from database in a flow | the retrieve action's XPath constraint | see `microflow-common` |
| Page data source (database) | the data source's constraint | see `page-gen-common` data sources |
| Entity access rule | `DomainModels$AccessRule.xPathConstraint` | a plain string; see `security.md` |

In a JSON payload the constraint is an ordinary string. Single quotes inside it need no escaping:
`"xPathConstraint": "[Main.Order_Account = '[%CurrentUser%]']"`.

## Starter rules

- **Every access rule has a row constraint.** An access rule without one gives the role every
  row. The only accepted unconstrained rules are on reference data every signed-in user may see
  (for example a list of countries); the plan names them.
- **Tables never send an unbounded list.** A data grid uses a database source with an XPath on
  the holder (`[Main.Order_Customer = '[%CurrentObject%]']` style constraints or the page
  parameter), or a flow with offset/limit plus a separate count.
- **Constrain to the current user through the account.** Data links to Core's Account, which
  generalizes `System.User`, so `[Main.Order_Account = '[%CurrentUser%]']` works directly.
- **Filter in the database, not after.** A retrieve followed by a filter in a loop or list
  operation loads every row first. Put the condition in the constraint.

## Common patterns

```
[Main.Order_Account = '[%CurrentUser%]']                         own rows
[Main.OrderLine_Order/Main.Order/Main.Order_Account = '[%CurrentUser%]']   child of own rows
[Status = 'Open']                                                enumeration: the value key
[Status = 'Open' or Status = 'Submitted']
[OrderDate >= '[%BeginOfCurrentDay%]']
[not(Main.Order_Customer/Main.Customer)]                         no customer set
[Main.Order_Customer = $Customer]                                flow variable (retrieve only)
```

## Common mistakes

| Mistake | Fix |
|---|---|
| Unqualified association: `[Order_Customer = ...]` | Always `Module.Association` (`CE0111` path errors) |
| Enumeration caption: `[Status = 'Awaiting approval']` | Use the value key, case-sensitive: `'AwaitingApproval'` |
| Unquoted token: `[%CurrentUser%]` bare | Tokens are quoted: `'[%CurrentUser%]'` |
| `not` used as an operator | `not(...)` is a function |
| SQL habits: `LIKE`, `IN`, `IS NULL`, double quotes | `contains()`, `or`, `= empty`, single quotes |
| Flow variable (`$Order`) in an access rule | Access rules only know tokens; no variables |
| `[%CurrentObject%]` in an access rule | Not available there; go through the user instead |
| Deep paths (4+ hops) in a hot list | Shorten via a direct association or a view entity |
| Moving a case-insensitive check into the query: `[Name = $Typed]` in place of `toLowerCase(...) = toLowerCase(...)` over a list | `=` on a string is case-sensitive on PostgreSQL, so "ACME" passes a check that "Acme" exists. Narrow with `[contains(Name, $Typed)]` (case-insensitive) and finish with a list Find on `toLowerCase(trim(...)) = toLowerCase(...)` |
| Comparing an association to an attribute value | Compare to an object (`$Customer`) or walk to the attribute: `Main.Order_Customer/Main.Customer/Code = 'X'` |

## Access rule constraints: extra care

- The constraint is applied on every read and write by that role, including from other modules'
  pages. Keep it simple and indexed: the attributes and associations it uses are on the hot path.
- Several rules for the same role combine with OR. A broad rule added "for one screen" widens the
  role everywhere. Prefer a tighter rule or a server-side flow.
- Anonymous roles get no rules on stored entities at all (see `security.md`, token links).
- After writing, read the rule back: a typo in a path fails the error check, but a wrong-but-valid
  path silently returns the wrong rows. Prove it at Gate 5 by signing in as each affected role.

## Empty result, no error

1. Enumeration value key vs caption, or wrong case.
2. The role's access rule hides the rows (the retrieve applies entity access when the flow does).
3. The association points the other way than assumed; read it back in the domain model.
