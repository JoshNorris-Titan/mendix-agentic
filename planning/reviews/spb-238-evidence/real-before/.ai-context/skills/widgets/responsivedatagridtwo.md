# Responsive Data grid 2

- **Widget ID:** `incentro.responsivedatagridtwo.ResponsiveDatagridTwo`
- **Type:** PLUGGABLEWIDGET
- **Version:** 1.0.8

## MDL Example

```sql
PLUGGABLEWIDGET 'incentro.responsivedatagridtwo.ResponsiveDatagridTwo' widget1 {
  datagridwidget {
    -- widgets for `dataGridWidget`
  }
  breakpoint item1   -- one entry of `breakpoints`
}
```

## Properties

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `dataGridWidget` | widgets | Yes |  | Place a Datagridv2 widget inside. |
| `keepLastBoolean` | boolean |  | true | Set to true if the last column contains actions or data that should stay in row. |
| `RenderChevron` | enumeration |  | left |  |
| `forceAutoFill` | boolean |  | true | Make sure at least 1 column is set to autofill for responsive use. only disab... |
| `breakpoints` | object |  |  | Good defaults:
mobile - 576px - 3 columns
tablet   - 992px - 5 columns |
| `DS` | datasource |  |  | When the widget needs to reload because the data grid 2 reloads it's data. |

## Child Slots (curly-brace blocks)

| MDL keyword | Widget property |
|-------------|----------------|
| `datagridwidget` | `dataGridWidget` |

## Object Lists (repeating child entries)

### `breakpoint` → property `breakpoints`

Item properties:

| Property | Operation |
|----------|-----------|
| `for` | primitive |
| `value` | primitive |
| `columns` | primitive |

