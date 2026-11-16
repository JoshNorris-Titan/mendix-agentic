# PUR — Add tooltip to "My Plants" dropdown

## Target
`comboBox11` (attribute `UserPreferences_AssignedPlants`) on page
`PurchaseApprovals.UserPreferences`, folder `User/UserPreferences`. This is the only widget
in the app captioned "My Plants" — currently:
```
container container35 (Class: 'input-container') {
  statictext (Content: 'My Plants')
  combobox comboBox11 (
    Attribute: UserPreferences_AssignedPlants,
    DataSource: database from PurchaseApprovals.Plant,
    Class: 'input-dropdown'
  )
}
```
The combobox widget itself has no native tooltip/help-text property (checked its full
property list — none exists), so this needs the marketplace **Tooltip** widget
(`com.mendix.widget.web.tooltip.Tooltip`), placed next to the label.

## Precedent in this project
`PurchaseApprovals` doesn't use the Tooltip widget yet, but it's already used elsewhere in
this app (AgentCommons, MCPClient modules) with a consistent convention: a small container
wraps the tooltip widget right next to a label, e.g. on `MCPClient.ConsumedMCPService_NewEdit`:
```
container container59 (Class: 'icon-info-wrapper') {
  pluggablewidget 'com.mendix.widget.web.tooltip.Tooltip' tooltip11 (
    renderMethod: custom,
    tooltipPosition: bottom,
    arrowPosition: none,
    openOn: hover,
    Class: 'agent-tooltip'
  )
}
```
That convention relies on custom trigger content (an icon) and CSS classes (`icon-info-wrapper`,
`agent-tooltip`) scoped to those modules — not confirmed to exist in `PurchaseApprovals`'
own styling. To avoid depending on someone else's CSS, this plan uses the Tooltip widget's
**built-in text render method** instead of `custom`, with the label itself as the trigger —
no new icon/CSS needed.

## The change (Studio Pro steps for Josh)
1. Open page `PurchaseApprovals.UserPreferences`, find `container35` ("My Plants" row).
2. Drag a **Tooltip** widget (from the widget toolbox / marketplace widgets — same one used
   in AgentCommons/MCPClient pages) into `container35`, positioned so it wraps or sits next
   to the existing `statictext` "My Plants" label.
3. Configure the Tooltip widget:
   - **Trigger** (content slot): move the existing "My Plants" `statictext` inside the
     tooltip's trigger slot (so hovering the label itself shows the tooltip). If Studio Pro
     makes that awkward, alternative: leave the label as-is and put a small info icon in the
     trigger slot instead — either is acceptable, trigger just needs to wrap something
     visible.
   - **Render method**: `Text` (not Custom) — this uses the `textMessage` property directly,
     no child widget needed for the message.
   - **Text message**: `The plants assigned to you for quick access when creating requests.`
   - **Tooltip position**: `Top` (label sits above the dropdown, so top avoids overlapping
     the combobox).
   - **Open on**: `Hover`.
4. Save.

Equivalent MDL (for reference only — do this in Studio Pro, not via `mxcli exec`):
```
pluggablewidget 'com.mendix.widget.web.tooltip.Tooltip' tooltip1 (
  renderMethod: text,
  textMessage: 'The plants assigned to you for quick access when creating requests.',
  tooltipPosition: top,
  openOn: hover
) {
  trigger {
    statictext (Content: 'My Plants')
  }
}
```

## Acceptance criteria
- `DESCRIBE PAGE PurchaseApprovals.UserPreferences` shows a
  `pluggablewidget 'com.mendix.widget.web.tooltip.Tooltip'` inside `container35`, with
  `renderMethod: text` and `textMessage: 'The plants assigned to you for quick access when
  creating requests.'`.
- Runtime check: open User Preferences in the running app, hover the "My Plants" label —
  tooltip text appears above the field.

## Risks / gotchas
- Don't touch `comboBox8` ("Plants", a different field) or `comboBox11` on any other page —
  this is the one instance captioned "My Plants".
- Keep this independent of the plant-sort fix in `plans/PUR-plant-dropdown-sort.md` — same
  container/page, different widgets, safe to do in either order or the same session.
