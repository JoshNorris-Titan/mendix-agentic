# Navigation

Read this when the plan adds, moves or removes a menu item, or changes a home page, role-based home
page, sign-in page or not-found page. Only change navigation when the approved plan says so.

## Mechanics: read Studio Pro's `navigation` skill first

`read_file /skills/navigation/SKILL.md` (11.15.0). It covers the document shape, profiles, menu
grouping and page parameters in menu actions. Get the exact shapes with `ped_get_schema`
(`kind: "element"`) for `Navigation$NavigationProfile`, `Menus$MenuItem`, `Navigation$HomePage`
and `Navigation$RoleBasedHomePage` before writing.

## Where Mendix's skills and the starter disagree

| Mendix says | The starter does |
| --- | --- |
| After creating any page, add a menu item for it (page-gen-common calls this mandatory) | Add only the items the plan names. Detail and popup pages never go in the menu. |
| Replace a placeholder home page automatically | Never. The starter ships its own entry page; home page changes are planned. |
| Pick an icon for every item, Atlas icons included | Icons only from the project's own icon collection; none if it has no fitting one. |
| Group related pages under a parent with no action | Same, one level deep. |

## Reading

The navigation document is a project-level singleton: `ped_read_document` with
`documentType: "Navigation$NavigationDocument"` and no `documentName`. Readable on 11.15.0
(confirmed 2026-10-22). At depth 3 the profile shows its home page and app title, but each menu item
is a stub. Read the menu directly:

```json
{"documentType":"Navigation$NavigationDocument",
 "paths":["/profiles/0/menuItemCollection/items"],"depth":4}
```

Find the profile by `kind` (`Responsive` for the web app); do not assume it is index 0.

## Adding a menu item

Read every target page first (`pg_read_page`). If it has parameters, the item must map them: an
expression such as `$currentUser`, or a `Pages$CreateObjectClientAction` that opens it with a new
object. A page that needs a holder is usually opened by an `ACT_` microflow item instead, which
creates the holder and shows the page.

```json
{"documentType":"Navigation$NavigationDocument","operations":[
 {"path":"/profiles/0/menuItemCollection/items","operation":{"type":"add","value":
  {"$Type":"Menus$MenuItem",
   "caption":"Orders",
   "action":{"$Type":"Pages$MicroflowClientAction","disabledDuringExecution":true,
     "microflowSettings":{"$Type":"Pages$MicroflowSettings",
       "microflow":"Orders.ACT_Order_OpenOverview","parameterMappings":[],
       "outputMappings":[],"progressBar":"None","asynchronous":false,
       "formValidations":"None"}},
   "items":[]}}}]}
```

- `ped_update_document` omits `documentName` for this document. Omit properties at their schema
  default.
- The constructor's `caption` is a plain string, not a `Texts$Text` (seen on 11.15.0, Ameristar
  Orion X). It fills the default language. For any other language in the app's language settings
  (`app-settings.md`), read the item back and set that translation on the persisted caption.
- A child item goes into the parent's `items` array (`.../items/2/items`).
- Removing an item is a `remove` on its array with its index as read. Write down the item's full
  content first: Ctrl+Z in Studio Pro does not undo a connection write.
- Finish with `ped_check_errors` filtered to `documentType: "Navigation$NavigationDocument"`.

Reading and writing both work on 11.15.0: menu items, the home page and role-based home pages
were set this way on Ameristar Orion X. If an update is refused, park it and hand Josh the exact
change to make in Studio Pro.

## Home pages, sign-in and not-found

- Default home: `set` on `/profiles/<i>/homePage` with a whole `Navigation$HomePage` (`page` or
  `microflow`, not both).
- Per-role home: `add` a `Navigation$RoleBasedHomePage` (`userRole` plus `page` or `microflow`) to
  `/profiles/<i>/roleBasedHomePages`. A role whose home needs a holder points at an `ACT_` flow.
- Sign-in page: `/profiles/<i>/loginPageSettings` (`Pages$PageSettings`). The starter points it at
  its own sign-in page, never an Atlas or Administration one.
- Not-found: `/profiles/<i>/notFoundHomepage` (`Navigation$NotFoundHomePage`), the starter's own
  error page.
- Never remove and re-add a profile to change a property: it wipes the menu and settings. Never
  remove the `Responsive` profile.

## What cannot be done over the connection

- **Who sees an item is not a menu setting.** Menu items show or hide by the user role's access to
  the target page or microflow. Fix visibility in security, not here.
- **The menu widget lives in the layout.** Up to 11.15 layouts are not reachable ("No API registered for unit
  type 'Pages$Layout'", 11.15.0; from 11.16 Claude changes them itself: the `mendix-layouts` skill), so there where the menu renders and how it looks is a Studio Pro step for
  Josh plus theme CSS (`styling.md`).
- **No standalone menu documents.** Mendix's skill forbids `Menus$MenuDocument` for profile menus;
  the starter does not use them at all.
- **Batching several profile adds** gives misleading "Index out of range" errors; one profile per
  call (from Mendix's skill; the starter rarely adds profiles).
- **Version check.** Menu writes save themselves on 11.15 like every connection write. The app
  title was set over the connection on Ameristar Orion X (it showed after the next restart);
  the app icon is unverified on 11.15.
