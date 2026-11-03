# Model conventions

Read this when a plan adds an entity, a list screen, a dashboard, a tunable value or an
integration, and when reviewing one. These are the L3 rules beyond naming. Naming and placement
are in the mendix-agentic plugin's `rules/naming.json`; mechanics are in the `studio-pro-authoring` chapters
(`domain-model.md`, `pages.md`, `grid-tables.md`).

## Explicit logic, not implicit entity behaviour

Never add, on any entity in Main or Core:

| Never | Instead |
|---|---|
| Attribute default values | The create flow sets each value |
| Entity validation rules | A `VAL_` flow, called by the `ACT_` save flow |
| Event handlers (before/after create, commit, delete, rollback) | Call the `SUB_` flow explicitly where the change happens |
| Calculated attributes | A stored attribute, recalculated by exactly one `SUB_` flow |

**One exception:** a business key (below) may carry a unique and a required validation rule,
because only the database can guarantee uniqueness.

## Data changes go through flows

Pages call `ACT_` flows to save and delete; never the default Save or Delete button actions.
The same holds for every other way data gets in: published APIs, imports and seeding call the
same `SUB_`/`VAL_` flows. Access rules grant no create or delete (`scaffold-security`), so the
flows are the only way in.

## Holder objects for screens

Screen state never lives on a business entity.

- **List screen** → one non-persistent `<Object>Selection` entity in the object's module:
  filter attributes, sort column and direction, page number and page size. The screen's data
  source is a `DS_` flow that takes the Selection and returns one page of rows; a separate
  count drives Previous/Next. Never an unbounded list; never "Load more".
- **Dashboard** → one non-persistent `<Role>Helper` (or `<Object>Helper`) holding the
  dashboard's figures and switches, filled by its `DS_` flow.
- A holder is created with its first screen, not at setup: its attributes are that screen's
  filters, which are not known before the screen is planned.
- Holders are non-persistent: no business key, no index, no expected size. A holder shown on a
  page needs access rules for the roles that see it. Rules on non-persistent entities take no
  XPath constraint, so the row-constraint rule does not apply to them; grant only the members
  the page shows.

## Configuration lives in Core constants

- Every tunable value (limits, retention periods, URLs, switches, email addresses) is a
  `CONST_` constant in `Core/998. Configuration`. The reviewer flags hard-coded values that
  belong there.
- **`Core.CONST_IsTestEnv`** (Boolean, default `False`): the test switch. It unlocks Core 996
  (seeding, reset, test accounts). It defaults to off and is switched on only in local and test
  environments. Seed and reset flows also refuse to run on the production URL.
- **Secrets never live in the model.** A constant holding a credential or key ships with a
  blank default, is never exposed to the client, and is set (masked) in the Cloud Portal per
  environment. Local run configurations hold no real secrets.
- `exposedToClient` stays false unless a page or nanoflow must read the value; say why in the
  constant's documentation.
- Every constant gets a row in the environment register (intended Portal value per
  environment) once that layer exists.

## Documentation lives on the element

Every entity, attribute that is not self-explanatory, flow, page, constant and enumeration
carries its explanation in its own Documentation property: what it is for, who calls it, and
anything surprising. No separate document that repeats it and drifts. Workspace docs hold only
what has no element to live on (the folder record, environment register, decisions).

## Expected size and indexes

- Every **stored** entity's documentation starts with its expected size, for example
  `Expected size: ~50k rows/year.` or `Expected size: under 1,000 rows.`
- An entity expected past about **10,000 rows** gets indexes on what its data sources filter
  and sort by: most selective attribute first, at most three attributes per index.
- Associations are indexed by the database already; do not add indexes for them.
- The plan lists each new index; the reviewer checks entities past the threshold.

## Business key only where rows leave the app

- An entity whose rows are synced, imported, exported or referenced from outside gets one
  business key attribute: unique and required, with the two validation rules
  (`RequiredRuleInfo`, `UniqueRuleInfo`). Name it for what it is (`OrderNumber`, `ExternalId`).
- Internal-only entities (logs, join entities, holders, the change log) get none.
- Adding uniqueness to an entity that already holds data runs a duplicate check at deployment;
  the plan says how existing duplicates are handled.
- `Core.Account` needs none: its identifier is the email, which is also `System.User.Name`,
  already unique.

## Pages use only their own module's data

A page in Main shows Main's entities; a page in Core shows Core's. Cross-module data reaches a
page through a flow or a view entity. The exception: Core's account and configuration entities
may be used directly on any page. Never bind a page straight to a Marketplace module's entities;
they change on upgrade.
