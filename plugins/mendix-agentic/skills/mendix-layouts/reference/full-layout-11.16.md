# A full layout on Studio Pro 11.16, as sent

These calls made a layout with a sidebar, a top bar and two placeholders, and a page on it, on the 11.16.0 and 11.16.1 test
apps (SPB-308, 2026-12-27): 0 errors, and the running app showed both. Results and what wasn't tried:
`studio-pro-authoring/reference/tested-limits.md`, *A full layout on 11.16.0 and 11.16.1*. Up to 11.15 `ped_create_document`
refuses a layout (the scaffold protocol, `../SKILL.md`); from 11.17 it is a script (`studio-pro-authoring/reference/studio-pro-11.17.md`).

Put your own module, names, classes and flows in. The `NAV_` microflows must exist first, with the roles that should see each button.
`Context` can't be a placeholder's name.

## The layout: `ped_create_document`

```json
{
 "documents": [
  {
   "documentType": "Pages$Layout",
   "moduleName": "MyFirstModule",
   "documentName": "Layout_Shell",
   "documentContent": {
    "$Type": "Pages$Layout",
    "name": "Layout_Shell",
    "appearance": {"$Type": "Pages$Appearance", "class": "layout-proof", "style": "", "designProperties": []},
    "content": {
     "$Type": "Pages$WebLayoutContent",
     "layoutType": "Responsive",
     "widgets": [
      {
       "$Type": "Pages$ScrollContainer",
       "name": "cntShell",
       "layoutMode": "Sidebar",
       "appearance": {"$Type": "Pages$Appearance", "class": "shell", "style": "", "designProperties": []},
       "left": {
        "$Type": "Pages$ScrollContainerRegion",
        "widgets": [
         {
          "$Type": "Pages$DivContainer",
          "name": "cntSide",
          "appearance": {"$Type": "Pages$Appearance", "class": "side", "style": "", "designProperties": []},
          "widgets": [
           {
            "$Type": "Pages$DynamicText",
            "name": "txtBrand",
            "renderMode": "H4",
            "content": {"$Type": "Pages$ClientTemplate", "text": "Proof shell"}},
           {
            "$Type": "Pages$ActionButton",
            "name": "btnHome",
            "caption": {"$Type": "Pages$ClientTemplate", "text": "Home"},
            "renderType": "Link",
            "appearance": {"$Type": "Pages$Appearance", "class": "side-item", "style": "", "designProperties": []},
            "action": {
             "$Type": "Pages$MicroflowClientAction",
             "microflowSettings": {"$Type": "Pages$MicroflowSettings", "microflow": "MyFirstModule.NAV_Sidebar_Home", "formValidations": "None"}}},
           {
            "$Type": "Pages$ActionButton",
            "name": "btnOrders",
            "caption": {"$Type": "Pages$ClientTemplate", "text": "Orders"},
            "renderType": "Link",
            "appearance": {"$Type": "Pages$Appearance", "class": "side-item", "style": "", "designProperties": []},
            "action": {
             "$Type": "Pages$MicroflowClientAction",
             "microflowSettings": {"$Type": "Pages$MicroflowSettings", "microflow": "MyFirstModule.NAV_Sidebar_Orders", "formValidations": "None"}}}]},
         {
          "$Type": "Pages$NavigationTree",
          "name": "navTree",
          "menuSource": {"$Type": "Pages$NavigationSource", "navigationProfile": "Responsive"}}],
        "appearance": {"$Type": "Pages$Appearance", "class": "region-sidebar", "style": "", "designProperties": []},
        "sizeMode": "Pixels",
        "size": 232,
        "toggleMode": "ShrinkContentInitiallyOpen"},
       "top": {
        "$Type": "Pages$ScrollContainerRegion",
        "widgets": [
         {
          "$Type": "Pages$DivContainer",
          "name": "cntTop",
          "appearance": {"$Type": "Pages$Appearance", "class": "topbar-content", "style": "", "designProperties": []},
          "widgets": [
           {
            "$Type": "Pages$ActionButton",
            "name": "btnSkip",
            "caption": {"$Type": "Pages$ClientTemplate", "text": "Skip to main content"},
            "renderType": "Link",
            "appearance": {"$Type": "Pages$Appearance", "class": "side-item", "style": "", "designProperties": []},
            "action": {
             "$Type": "Pages$MicroflowClientAction",
             "microflowSettings": {"$Type": "Pages$MicroflowSettings", "microflow": "MyFirstModule.NAV_SkipToMain", "formValidations": "None"}}},
           {
            "$Type": "Pages$SidebarToggleButton",
            "name": "btnToggle",
            "caption": {"$Type": "Pages$ClientTemplate", "text": "Menu"}},
           {"$Type": "Pages$Placeholder", "name": "TopbarEnd"}]}],
        "appearance": {"$Type": "Pages$Appearance", "class": "region-topbar", "style": "", "designProperties": []}},
       "center": {
        "$Type": "Pages$ScrollContainerRegion",
        "widgets": [
         {
          "$Type": "Pages$DivContainer",
          "name": "cntMain",
          "appearance": {"$Type": "Pages$Appearance", "class": "main", "style": "", "designProperties": []},
          "widgets": [{"$Type": "Pages$Placeholder", "name": "Main"}]}],
        "appearance": {"$Type": "Pages$Appearance", "class": "region-content", "style": "", "designProperties": []}}}]}},
   "folderPath": "Layouts/Shell"}]}
```

A region's `sizeMode`, `size` and `toggleMode` were sent for the sidebar only; the others took Studio Pro's defaults.

## A page on it: `ped_create_document`

One argument for each placeholder, named `<Module>.<Layout>.<Placeholder>`.

```json
{
 "documents": [
  {
   "documentType": "Pages$Page",
   "moduleName": "MyFirstModule",
   "documentName": "ZZ_Shell_View",
   "documentContent": {
    "$Type": "Pages$Page",
    "name": "ZZ_Shell_View",
    "title": {"$Type": "Texts$Text", "text": "Shell proof"},
    "parameters": [],
    "variables": [],
    "allowedRoles": ["MyFirstModule.User"],
    "layoutCall": {
     "$Type": "Pages$LayoutCall",
     "layout": "MyFirstModule.Layout_Shell",
     "arguments": [
      {
       "$Type": "Pages$LayoutCallArgument",
       "parameter": "MyFirstModule.Layout_Shell.TopbarEnd",
       "widgets": [
        {
         "$Type": "Pages$DynamicText",
         "name": "txtTop",
         "renderMode": "Text",
         "content": {"$Type": "Pages$ClientTemplate", "text": "In the top bar"}}]},
      {
       "$Type": "Pages$LayoutCallArgument",
       "parameter": "MyFirstModule.Layout_Shell.Main",
       "widgets": [
        {
         "$Type": "Pages$DynamicText",
         "name": "txtMain",
         "renderMode": "H1",
         "content": {"$Type": "Pages$ClientTemplate", "text": "In the main part"}}]}]}}}]}
```

## Changing it: `ped_update_document`

`documentType: "Pages$Layout"`, `documentName: "MyFirstModule.Layout_Shell"`, one of these in `operations` each time, in this order; all were saved:

```json
[{"path": "/content/widgets/0/left/appearance/class", "operation": {"type": "set", "value": "region-sidebar changed"}},
 {"path": "/content/widgets/0/left/widgets/0/widgets", "operation": {"type": "add", "index": 2, "value":
  {
   "$Type": "Pages$ActionButton",
   "name": "btnMiddle",
   "caption": {"$Type": "Pages$ClientTemplate", "text": "Reports"},
   "renderType": "Link",
   "appearance": {"$Type": "Pages$Appearance", "class": "side-item", "style": "", "designProperties": []},
   "action": {
    "$Type": "Pages$MicroflowClientAction",
    "microflowSettings": {"$Type": "Pages$MicroflowSettings", "microflow": "MyFirstModule.NAV_Sidebar_Orders", "formValidations": "None"}}}}},
 {"path": "/content/widgets/0/left/widgets/0/widgets/1/caption", "operation": {"type": "set", "value": {"$Type": "Pages$ClientTemplate", "text": "Start"}}},
 {"path": "/content/widgets/0/left/widgets/0/widgets", "operation": {"type": "remove", "index": 3}},
 {"path": "/content/widgets/0/top/widgets/0/widgets", "operation": {"type": "add", "value": {"$Type": "Pages$Placeholder", "name": "Breadcrumb"}}}]
```

Read the layout first (`ped_read_document`, `paths: ["/"]`, `depth: 8`) for the indexes, and check after with `ped_check_errors`.
