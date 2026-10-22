# The folder tree

Read this when creating any document (to choose its `folderPath`), when a new role or main
business object arrives, or when reviewing placement. The numbers are also in the plugin's
`rules/naming.json` under `folders`; that file wins if the two ever differ.

## Shape

Folder names are `<number>. <Name>`, the same form Titan Time uses (`995. Unit Tests`).
Inside each numbered folder, as needed: `Flows`, `Pages`, `Popups`. A `folderPath` therefore
looks like `500. ObjectA/Pages` or `995. Unit Tests/500. ObjectA`. `folderPath` accepts
the dot and space on create for flows and constants (Ameristar Orion X, 11.15.0). If a create is
refused for it, park the document per `new-mendix-project/reference/manual-steps.md` and never
rename a folder to get round it.

```
Main
  100. <Role 1>          screens and actions that role works in: its dashboard, its own lists
  200. <Role 2>
  300. <Role 3>
  400. <Role 4>
  500. <Object 1>        everything about one business object: pages, flows, ENUM_, VAL_
  600. <Object 2>
  700. <Object 3>
  800. <Object 4>
Core
  900. Administrator     the Administrator's dashboard and screens
  901. Account           Account and AccountProfile: pages, flows
  902. Email             reserved for the add-email add-on
  903. Password          change, reset, first-login change
  904. Access Links      reserved for the add-email / add-token-links add-ons
  905. Navigation        entry and not-found pages, the skip-link nanoflow (scaffold-theme)
  993. Change Log        the general status-change log (scaffold-core-module)
  994. Migrations        self-running data migrations (scaffold-core-module)
  995. Unit Tests        every UT_ flow, subfolders mirror the folder of the flow under test
  996. Test Utilities   seeding, reset, test accounts; gated by CONST_IsTestEnv
  997. Scheduled Events  SCE_ flows and their _Guarded wrappers (scaffold-core-module)
  998. Configuration     every CONST_
<Theme module>           no numbered folders; owned by scaffold-theme
```

## Rules

- **People first, then things.** A screen that belongs to one role's way of working goes in that
  role's folder; a page or flow about one object goes in the object's folder. When both fit,
  the object wins (a role's dashboard is the role's; the object's edit page is the object's).
- **More than four.** Roles or objects beyond four take the fifties (150, 250 … for roles,
  550, 650 … for objects). Keep 100–499 for people and 500–899 for things.
- **Supporting entities** (lines, links, small lookups) have no folder of their own; their pages
  and flows go in the folder of the object they belong to.
- **Enumerations** go in the folder of the object they describe, at its top level (not in
  Flows or Pages). An enumeration shared by several objects goes with the one that owns it.
- **Constants** go only in `Core/998. Configuration`.
- **Unit tests** go only in `Core/995. Unit Tests/<folder of the flow under test>`, and nothing
  else goes in 995. This is a reviewer rule (`PLACE-UNIT-TEST`).
- **Popups** are pages opened as popups; same naming suffixes as pages.
- **Nothing at a module root** except the singletons (domain model, module settings, module
  security). A page created without a folder lands at the root (seen on 11.12.2); move it.
- Core never depends on Main, **except the unit tests in 995**, which call Main's flows (Josh's
  decision, 2026-10-22). A role's home flow in Main may call Core; never the other way round.

## Empty folders

The connection has no folder tool and no delete. `ped_create_document` with a `folderPath`
creates missing folders on the way (stated by the 11.15 tool description; seen with Titan
Time's tooling on 11.12.2). The starter's choice:

- Folders appear with their first document. Setup does not create empty ones.
- `docs/model-structure.md` in the workspace is the record of which number belongs to which
  role or object, so a folder that does not exist yet still has its number.
- No placeholder documents, ever. They would need a manual delete and would show up in the
  reviewer's change list.
- Josh may create the empty skeleton by hand in Studio Pro if he wants to see it.
- A `Projects$Folder` constructor schema exists, but creating one as a document is untested
  (unverified on 11.15). Try it only as an approved write test, in a throwaway module.

## Adding a role or object later

1. Take the next free number from `docs/model-structure.md` and add the row there first.
2. The plan (Gate 2) names the folder for each new document.
3. A new role also needs its module roles and user role (`scaffold-security`).
