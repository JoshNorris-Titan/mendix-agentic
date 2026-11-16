# Searchable Selector

- **Widget ID:** `mendix.searchablereferenceselectormxnine.SearchableReferenceSelectorMxNine`
- **Type:** PLUGGABLEWIDGET
- **Version:** 7.0.0

## MDL Example

```sql
PLUGGABLEWIDGET 'mendix.searchablereferenceselectormxnine.SearchableReferenceSelectorMxNine' widget1 {
  optioncustomcontent {
    -- widgets for `optionCustomContent`
  }
  referencesetvaluecontent {
    -- widgets for `referenceSetValueContent`
  }
  footercontent {
    -- widgets for `footerContent`
  }
  searchattribute item1   -- one entry of `searchAttributes`
}
```

## Properties

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `placeholder` | textTemplate |  |  |  |
| `selectionType` | enumeration |  | enumeration |  |
| `reference` | association | Yes |  |  |
| `referenceSet` | association | Yes |  |  |
| `selectableObjects` | datasource | Yes |  |  |
| `selectableCondition` | expression |  | true |  |
| `enumAttribute` | attribute | Yes |  |  |
| `enumFilterType` | enumeration |  | OFF |  |
| `enumFilterList` | expression | Yes |  | Comma seperated list of the Enum's keys to include/exclude them |
| `booleanAttribute` | attribute | Yes |  |  |
| `trueLabel` | textTemplate |  |  |  |
| `falseLabel` | textTemplate |  |  |  |
| `optionTextType` | enumeration |  | text |  |
| `displayAttribute` | attribute | Yes |  |  |
| `optionExpression` | expression | Yes |  |  |
| `optionCustomContent` | widgets | Yes |  |  |
| `isSearchable` | boolean |  | true |  |
| `filterMode` | enumeration |  | SERVER |  |
| `filterDelay` | integer | Yes | 500 |  |
| `filterType` | enumeration |  | auto |  |
| `filterFunction` | enumeration |  | contains |  |
| `searchAttributes` | object |  |  |  |
| `searchText` | attribute |  |  |  |
| `hasMoreResultsManual` | expression |  |  | Expression to determine when to show the More Results Text (Easiest to includ... |
| `onClickMoreResultsText` | action |  |  | Mx Action that can be used to increase the page size on your data source when... |
| `selectStyle` | enumeration |  | dropdown |  |
| `loadDataMode` | enumeration |  | INITIAL |  |
| `optionsStyleSingle` | enumeration |  | cell |  |
| `optionsStyleSet` | enumeration |  | cell |  |
| `maxItems` | expression |  | 50 | Limits the items shown. If 0, no limit is set. |
| `allowLoadingSelect` | boolean |  | true | Allow the user to select an option while the data source is loading? (i.e. ti... |
| `maxMenuHeight` | expression |  |  | Custom CSS Height for the select menu (default 15em) |
| `optionClassName` | expression |  |  | Add a custom CSS class based on each option |
| `dropdownIcon` | icon |  |  |  |
| `isCompact` | boolean |  | true | Displays the badges and comma's in-line with the search input |
| `clearSearchOnSelect` | boolean |  | true | Should the search text be cleared when the user selects an option? |
| `referenceSetStyle` | enumeration |  | badges | How the selected items are displayed |
| `referenceSetValue` | enumeration |  | SAME | The text displayed in the badge or comma |
| `badgeColor` | enumeration |  | default |  |
| `referenceSetValueContent` | widgets |  |  |  |
| `maxReferenceDisplay` | integer |  | 0 | How many many badges / items are displayed (0 = no limit) ~ remainder is disp... |
| `moreResultsText` | textTemplate |  |  | Text shown if the there are more results than what is being displayed. Clicki... |
| `noResultsText` | textTemplate |  |  | Message shown if no results were found |
| `loadingText` | textTemplate | Yes |  | Text shown in the dropdown while waiting for the data source |
| `autoFocusMode` | enumeration |  | OFF |  |
| `autoFocusOption_Enum` | expression | Yes |  | Finds the first Enum key that matches this text and auto focuses it
         ... |
| `autoFocusOption_Obj` | expression | Yes |  | Auto focus the first option that makes this expression true
                 |
| `showSelectAll` | boolean |  | true | Should the textbox have an icon to select all options? |
| `selectAllIconTitle` | textTemplate | Yes |  | Text shown when hovering on the select all icon |
| `selectAllIcon` | icon |  |  |  |
| `isClearable` | boolean |  | true | Should the textbox have an icon to clear the search text or current value? |
| `clearIconTitle` | textTemplate | Yes |  | Text shown when hovering on the clear icon |
| `clearAllIconTitle` | textTemplate | Yes |  | Text shown when hovering on the clear all icon |
| `clearIcon` | icon |  |  |  |
| `clearAllIcon` | icon |  |  |  |
| `showFooter` | boolean |  | false | When 'Yes', a container will appear below the widget to put footer content |
| `footerContent` | widgets |  |  |  |
| `onChange` | action |  |  |  |
| `onEnter` | action |  |  |  |
| `onLeave` | action |  |  |  |
| `onBadgeClick` | action |  |  | Action called when the user clicks on one of the currently selected values |
| `onExtraClick` | action |  |  | Action called when the user clicks on the (+n) text |
| `ariaRequired` | expression | Yes | false | The screen reader will announce this field is required |
| `ariaLabel` | textTemplate |  |  | The text read by a screen reader in place of a label on the screen |
| `ariaLiveText` | textTemplate |  |  | The text read by a screen reader for each option |
| `ariaSelectedText` | textTemplate |  |  | The text read by a screen reader when announcing the selected value(s) |
| `ariaSearchText` | textTemplate |  |  | The text read by a screen reader when announcing the search text |
| `valueAriaLabel` | textTemplate |  |  | Aria label for the text of the current value(s) |
| `extraAriaLabel` | textTemplate |  |  | Aria label for the extra text  |
| `ariaArrowKeyInstructions` | textTemplate |  |  | The text read aloud by a screen reader when there is already a value selected |
| `readOnlyStyle` | enumeration |  | TEXT | How the input will appear in read-only mode |

## Child Slots (curly-brace blocks)

| MDL keyword | Widget property |
|-------------|----------------|
| `optioncustomcontent` | `optionCustomContent` |
| `referencesetvaluecontent` | `referenceSetValueContent` |
| `footercontent` | `footerContent` |

## Object Lists (repeating child entries)

### `searchattribute` → property `searchAttributes`

Item properties:

| Property | Operation |
|----------|-----------|
| `searchAttribute` | attribute |

