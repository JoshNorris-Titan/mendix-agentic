# Rich Text

- **Widget ID:** `com.mendix.widget.custom.richtext.RichText`
- **Type:** PLUGGABLEWIDGET
- **Version:** 4.11.0

## MDL Example

```sql
PLUGGABLEWIDGET 'com.mendix.widget.custom.richtext.RichText' widget1 {
  imagesourcecontent {
    -- widgets for `imageSourceContent`
  }
  customfont item1   -- one entry of `customFonts`
  advancedconfig item1   -- one entry of `advancedConfig`
}
```

## Properties

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `stringAttribute` | attribute |  |  | The attribute used for the content of the text editor, recommendation is to u... |
| `enableStatusBar` | boolean |  | true |  |
| `preset` | enumeration |  | basic |  |
| `toolbarLocation` | enumeration | Yes | top |  |
| `readOnlyStyle` | enumeration |  | text | How the rich text editor will appear in read-only mode. |
| `formOrientation` | enumeration | Yes | horizontal | The form orientation for modals (Insert link, Insert image, Insert video). |
| `widthUnit` | enumeration |  | percentage |  |
| `width` | integer |  | 100 |  |
| `heightUnit` | enumeration |  | pixels |  |
| `height` | integer |  | 250 |  |
| `minHeightUnit` | enumeration |  | pixels |  |
| `minHeight` | integer |  | 250 |  |
| `maxHeightUnit` | enumeration |  | none |  |
| `maxHeight` | integer |  | 250 |  |
| `OverflowY` | enumeration |  | auto |  |
| `onChange` | action |  |  |  |
| `onFocus` | action |  |  |  |
| `onBlur` | action |  |  |  |
| `onLoad` | action |  |  |  |
| `onChangeType` | enumeration |  | onLeave |  |
| `spellCheck` | boolean |  | false |  |
| `defaultFontFamily` | textTemplate |  |  |  |
| `defaultFontSize` | textTemplate |  |  |  |
| `customFonts` | object |  |  |  |
| `imageSource` | datasource |  |  |  |
| `imageSourceContent` | widgets |  |  | Content of a image uploader |
| `enableDefaultUpload` | boolean |  | true |  |
| `statusBarContent` | enumeration |  | wordCount | Choose what to display in the status bar |
| `toolbarConfig` | enumeration |  | basic |  |
| `history` | boolean |  | true |  |
| `fontStyle` | boolean |  | true |  |
| `fontScript` | boolean |  | true |  |
| `list` | boolean |  | true |  |
| `indent` | boolean |  | true |  |
| `embed` | boolean |  | true |  |
| `align` | boolean |  | true |  |
| `code` | boolean |  | true |  |
| `fontColor` | boolean |  | true |  |
| `header` | boolean |  | true |  |
| `view` | boolean |  | true |  |
| `remove` | boolean |  | true |  |
| `tableBetter` | boolean |  | true |  |
| `advancedConfig` | object |  |  |  |

## Child Slots (curly-brace blocks)

| MDL keyword | Widget property |
|-------------|----------------|
| `imagesourcecontent` | `imageSourceContent` |

## Object Lists (repeating child entries)

### `customfont` → property `customFonts`

Item properties:

| Property | Operation |
|----------|-----------|
| `fontName` | primitive |
| `fontStyle` | primitive |

### `advancedconfig` → property `advancedConfig`

Item properties:

| Property | Operation |
|----------|-----------|
| `ctItemType` | primitive |

