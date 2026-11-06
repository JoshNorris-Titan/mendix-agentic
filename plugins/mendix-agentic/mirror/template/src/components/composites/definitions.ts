/**
 * GENERATED — do not edit. The property definitions of the pluggable widgets S8 renders, read from
 * the widget XML inside each `.mpk` in the checkout's widgets/ folder by translator/widget-xml.ts.
 * test/S8/definitions.test.ts fails when this file no longer matches the checkout's packages;
 * regenerate with `S8_WRITE_DEFINITIONS=1 npx vitest run test/S8/definitions.test.ts`.
 *
 * Erasable-only TypeScript (no JSON import), so plain Node can load it through translator/specs.ts.
 */
import type { WidgetDefinition } from "./definition-types.ts";

export const WIDGET_DEFINITIONS: Readonly<Record<string, WidgetDefinition>> = {
  "com.mendix.widget.web.datagrid.Datagrid": {
    "id": "com.mendix.widget.web.datagrid.Datagrid",
    "name": "Data grid 2",
    "version": "3.11.2",
    "package": "com.mendix.widget.web.Datagrid.mpk",
    "systemProperties": [],
    "properties": [
      {
        "key": "datasource",
        "type": "datasource",
        "isList": true
      },
      {
        "key": "refreshInterval",
        "type": "integer",
        "defaultValue": "0"
      },
      {
        "key": "columns",
        "type": "object",
        "isList": true,
        "properties": [
          {
            "key": "showContentAs",
            "type": "enumeration",
            "defaultValue": "attribute",
            "enumerationValues": [
              "attribute",
              "dynamicText",
              "customContent"
            ]
          },
          {
            "key": "attribute",
            "type": "attribute",
            "dataSource": "../datasource",
            "optional": true
          },
          {
            "key": "content",
            "type": "widgets",
            "dataSource": "../datasource",
            "optional": true
          },
          {
            "key": "dynamicText",
            "type": "textTemplate",
            "dataSource": "../datasource",
            "optional": true
          },
          {
            "key": "exportValue",
            "type": "textTemplate",
            "dataSource": "../datasource",
            "optional": true
          },
          {
            "key": "exportType",
            "type": "enumeration",
            "defaultValue": "default",
            "enumerationValues": [
              "default",
              "number",
              "date",
              "boolean"
            ]
          },
          {
            "key": "exportNumberFormat",
            "type": "expression",
            "optional": true,
            "returnType": "String"
          },
          {
            "key": "exportDateFormat",
            "type": "expression",
            "optional": true,
            "returnType": "String"
          },
          {
            "key": "header",
            "type": "textTemplate",
            "optional": true
          },
          {
            "key": "tooltip",
            "type": "textTemplate",
            "dataSource": "../datasource",
            "optional": true
          },
          {
            "key": "filter",
            "type": "widgets",
            "optional": true
          },
          {
            "key": "visible",
            "type": "expression",
            "defaultValue": "true",
            "returnType": "Boolean"
          },
          {
            "key": "sortable",
            "type": "boolean",
            "defaultValue": "true"
          },
          {
            "key": "resizable",
            "type": "boolean",
            "defaultValue": "true"
          },
          {
            "key": "draggable",
            "type": "boolean",
            "defaultValue": "true"
          },
          {
            "key": "hidable",
            "type": "enumeration",
            "defaultValue": "yes",
            "enumerationValues": [
              "yes",
              "hidden",
              "no"
            ]
          },
          {
            "key": "allowEventPropagation",
            "type": "boolean",
            "defaultValue": "true"
          },
          {
            "key": "width",
            "type": "enumeration",
            "defaultValue": "autoFill",
            "enumerationValues": [
              "autoFill",
              "autoFit",
              "manual"
            ]
          },
          {
            "key": "minWidth",
            "type": "enumeration",
            "defaultValue": "auto",
            "enumerationValues": [
              "auto",
              "minContent",
              "manual"
            ]
          },
          {
            "key": "minWidthLimit",
            "type": "integer",
            "defaultValue": "100"
          },
          {
            "key": "size",
            "type": "integer",
            "defaultValue": "1"
          },
          {
            "key": "alignment",
            "type": "enumeration",
            "defaultValue": "left",
            "enumerationValues": [
              "left",
              "center",
              "right"
            ]
          },
          {
            "key": "columnClass",
            "type": "expression",
            "dataSource": "../datasource",
            "optional": true,
            "returnType": "String"
          },
          {
            "key": "wrapText",
            "type": "boolean",
            "defaultValue": "false"
          }
        ]
      },
      {
        "key": "columnsFilterable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "onClickTrigger",
        "type": "enumeration",
        "defaultValue": "single",
        "enumerationValues": [
          "single",
          "double"
        ]
      },
      {
        "key": "onClick",
        "type": "action",
        "dataSource": "datasource",
        "optional": true
      },
      {
        "key": "onSelectionChange",
        "type": "action",
        "optional": true
      },
      {
        "key": "filtersPlaceholder",
        "type": "widgets",
        "optional": true
      },
      {
        "key": "itemSelection",
        "type": "selection",
        "dataSource": "datasource",
        "selectionTypes": [
          "None",
          "Single",
          "Multi"
        ]
      },
      {
        "key": "itemSelectionMethod",
        "type": "enumeration",
        "defaultValue": "checkbox",
        "enumerationValues": [
          "checkbox",
          "rowClick"
        ]
      },
      {
        "key": "autoSelect",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "itemSelectionMode",
        "type": "enumeration",
        "defaultValue": "clear",
        "enumerationValues": [
          "toggle",
          "clear"
        ]
      },
      {
        "key": "showSelectAllToggle",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "enableSelectAll",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "keepSelection",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "selectionCounterPosition",
        "type": "enumeration",
        "defaultValue": "bottom",
        "enumerationValues": [
          "top",
          "bottom",
          "off"
        ]
      },
      {
        "key": "loadingType",
        "type": "enumeration",
        "defaultValue": "spinner",
        "enumerationValues": [
          "spinner",
          "skeleton"
        ]
      },
      {
        "key": "refreshIndicator",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "pageSize",
        "type": "integer",
        "defaultValue": "20"
      },
      {
        "key": "pagination",
        "type": "enumeration",
        "defaultValue": "buttons",
        "enumerationValues": [
          "buttons",
          "virtualScrolling",
          "loadMore"
        ]
      },
      {
        "key": "useCustomPagination",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "customPagination",
        "type": "widgets",
        "optional": true
      },
      {
        "key": "showPagingButtons",
        "type": "enumeration",
        "defaultValue": "always",
        "enumerationValues": [
          "always",
          "auto"
        ]
      },
      {
        "key": "showNumberOfRows",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "pagingPosition",
        "type": "enumeration",
        "defaultValue": "bottom",
        "enumerationValues": [
          "bottom",
          "top",
          "both"
        ]
      },
      {
        "key": "loadMoreButtonCaption",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Load More"
      },
      {
        "key": "dynamicPageSize",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "dynamicPage",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "totalCountValue",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "dynamicItemCount",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "showEmptyPlaceholder",
        "type": "enumeration",
        "defaultValue": "none",
        "enumerationValues": [
          "none",
          "custom"
        ]
      },
      {
        "key": "emptyPlaceholder",
        "type": "widgets",
        "optional": true
      },
      {
        "key": "rowClass",
        "type": "expression",
        "dataSource": "datasource",
        "optional": true,
        "returnType": "String"
      },
      {
        "key": "customRowKey",
        "type": "expression",
        "dataSource": "datasource",
        "optional": true,
        "returnType": "String"
      },
      {
        "key": "columnsSortable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "columnsResizable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "columnsDraggable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "columnsHidable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "configurationStorageType",
        "type": "enumeration",
        "defaultValue": "attribute",
        "enumerationValues": [
          "attribute",
          "localStorage"
        ]
      },
      {
        "key": "configurationAttribute",
        "type": "attribute",
        "optional": true,
        "onChange": "onConfigurationChange"
      },
      {
        "key": "storeFiltersInPersonalization",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "onConfigurationChange",
        "type": "action",
        "optional": true
      },
      {
        "key": "filterSectionTitle",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "exportDialogLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Export progress"
      },
      {
        "key": "cancelExportLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Cancel data export"
      },
      {
        "key": "selectRowLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Select row"
      },
      {
        "key": "selectAllRowsLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Select all rows"
      },
      {
        "key": "singleSelectionColumnLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Select single row"
      },
      {
        "key": "selectingAllLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Selecting all items..."
      },
      {
        "key": "cancelSelectionLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Cancel selection"
      },
      {
        "key": "selectedCountTemplateSingular",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "%d row selected"
      },
      {
        "key": "selectedCountTemplatePlural",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "%d rows selected"
      },
      {
        "key": "selectAllText",
        "type": "textTemplate",
        "defaultText": "Select all rows in the data source"
      },
      {
        "key": "selectAllTemplate",
        "type": "textTemplate",
        "defaultText": "Select all %d rows in the data source"
      },
      {
        "key": "allSelectedText",
        "type": "textTemplate",
        "defaultText": "All %d rows selected."
      },
      {
        "key": "clearSelectionButtonLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Clear selection"
      }
    ]
  },
  "com.mendix.widget.web.datagridtextfilter.DatagridTextFilter": {
    "id": "com.mendix.widget.web.datagridtextfilter.DatagridTextFilter",
    "name": "Text filter",
    "version": "3.11.2",
    "package": "com.mendix.widget.web.DatagridTextFilter.mpk",
    "systemProperties": [],
    "properties": [
      {
        "key": "attrChoice",
        "type": "enumeration",
        "defaultValue": "auto",
        "enumerationValues": [
          "auto",
          "linked"
        ]
      },
      {
        "key": "linkedDs",
        "type": "datasource",
        "isList": true
      },
      {
        "key": "attributes",
        "type": "object",
        "isList": true,
        "optional": true,
        "properties": [
          {
            "key": "attribute",
            "type": "attribute",
            "dataSource": "../linkedDs"
          }
        ]
      },
      {
        "key": "defaultValue",
        "type": "expression",
        "optional": true,
        "returnType": "String"
      },
      {
        "key": "defaultFilter",
        "type": "enumeration",
        "defaultValue": "contains",
        "enumerationValues": [
          "contains",
          "startsWith",
          "endsWith",
          "greater",
          "greaterEqual",
          "equal",
          "notEqual",
          "smaller",
          "smallerEqual",
          "empty",
          "notEmpty"
        ]
      },
      {
        "key": "placeholder",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "adjustable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "delay",
        "type": "integer",
        "defaultValue": "500"
      },
      {
        "key": "valueAttribute",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "onChange",
        "type": "action",
        "optional": true
      },
      {
        "key": "screenReaderButtonCaption",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "screenReaderInputCaption",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Search"
      }
    ]
  },
  "com.mendix.widget.web.datagridnumberfilter.DatagridNumberFilter": {
    "id": "com.mendix.widget.web.datagridnumberfilter.DatagridNumberFilter",
    "name": "Number filter",
    "version": "3.9.0",
    "package": "com.mendix.widget.web.DatagridNumberFilter.mpk",
    "systemProperties": [],
    "properties": [
      {
        "key": "attrChoice",
        "type": "enumeration",
        "defaultValue": "auto",
        "enumerationValues": [
          "auto",
          "linked"
        ]
      },
      {
        "key": "linkedDs",
        "type": "datasource",
        "isList": true
      },
      {
        "key": "attributes",
        "type": "object",
        "isList": true,
        "optional": true,
        "properties": [
          {
            "key": "attribute",
            "type": "attribute",
            "dataSource": "../linkedDs"
          }
        ]
      },
      {
        "key": "defaultValue",
        "type": "expression",
        "optional": true,
        "returnType": "Decimal"
      },
      {
        "key": "defaultFilter",
        "type": "enumeration",
        "defaultValue": "equal",
        "enumerationValues": [
          "greater",
          "greaterEqual",
          "equal",
          "notEqual",
          "smaller",
          "smallerEqual",
          "empty",
          "notEmpty"
        ]
      },
      {
        "key": "placeholder",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "adjustable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "delay",
        "type": "integer",
        "defaultValue": "500"
      },
      {
        "key": "valueAttribute",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "onChange",
        "type": "action",
        "optional": true
      },
      {
        "key": "screenReaderButtonCaption",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "screenReaderInputCaption",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Search"
      }
    ]
  },
  "com.mendix.widget.web.datagriddatefilter.DatagridDateFilter": {
    "id": "com.mendix.widget.web.datagriddatefilter.DatagridDateFilter",
    "name": "Date filter",
    "version": "3.11.2",
    "package": "com.mendix.widget.web.DatagridDateFilter.mpk",
    "systemProperties": [],
    "properties": [
      {
        "key": "attrChoice",
        "type": "enumeration",
        "defaultValue": "auto",
        "enumerationValues": [
          "auto",
          "linked"
        ]
      },
      {
        "key": "linkedDs",
        "type": "datasource",
        "isList": true
      },
      {
        "key": "attributes",
        "type": "object",
        "isList": true,
        "optional": true,
        "properties": [
          {
            "key": "attribute",
            "type": "attribute",
            "dataSource": "../linkedDs"
          }
        ]
      },
      {
        "key": "defaultValue",
        "type": "expression",
        "optional": true,
        "returnType": "DateTime"
      },
      {
        "key": "defaultStartDate",
        "type": "expression",
        "optional": true,
        "returnType": "DateTime"
      },
      {
        "key": "defaultEndDate",
        "type": "expression",
        "optional": true,
        "returnType": "DateTime"
      },
      {
        "key": "defaultFilter",
        "type": "enumeration",
        "defaultValue": "equal",
        "enumerationValues": [
          "between",
          "greater",
          "greaterEqual",
          "equal",
          "notEqual",
          "smaller",
          "smallerEqual",
          "empty",
          "notEmpty"
        ]
      },
      {
        "key": "placeholder",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "adjustable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "valueAttribute",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "startDateAttribute",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "endDateAttribute",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "onChange",
        "type": "action",
        "optional": true
      },
      {
        "key": "screenReaderButtonCaption",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "screenReaderCalendarCaption",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "screenReaderInputCaption",
        "type": "textTemplate",
        "optional": true
      }
    ]
  },
  "com.mendix.widget.web.datagriddropdownfilter.DatagridDropdownFilter": {
    "id": "com.mendix.widget.web.datagriddropdownfilter.DatagridDropdownFilter",
    "name": "Drop-down filter",
    "version": "3.11.2",
    "package": "com.mendix.widget.web.DatagridDropdownFilter.mpk",
    "systemProperties": [],
    "properties": [
      {
        "key": "baseType",
        "type": "enumeration",
        "defaultValue": "attr",
        "enumerationValues": [
          "attr",
          "ref"
        ]
      },
      {
        "key": "linkedDs",
        "type": "datasource",
        "isList": true
      },
      {
        "key": "attrChoice",
        "type": "enumeration",
        "defaultValue": "auto",
        "enumerationValues": [
          "auto",
          "linked"
        ]
      },
      {
        "key": "attr",
        "type": "attribute",
        "dataSource": "linkedDs"
      },
      {
        "key": "auto",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "filterOptions",
        "type": "object",
        "isList": true,
        "optional": true,
        "properties": [
          {
            "key": "caption",
            "type": "textTemplate"
          },
          {
            "key": "value",
            "type": "expression",
            "returnType": "String"
          }
        ]
      },
      {
        "key": "refEntity",
        "type": "association",
        "dataSource": "linkedDs",
        "selectableObjects": "refOptions"
      },
      {
        "key": "refOptions",
        "type": "datasource",
        "isList": true,
        "optional": true
      },
      {
        "key": "refCaptionSource",
        "type": "enumeration",
        "defaultValue": "attr",
        "enumerationValues": [
          "attr",
          "exp"
        ]
      },
      {
        "key": "refCaption",
        "type": "attribute",
        "dataSource": "refOptions"
      },
      {
        "key": "refCaptionExp",
        "type": "expression",
        "dataSource": "refOptions",
        "returnType": "String"
      },
      {
        "key": "refSearchAttr",
        "type": "attribute",
        "dataSource": "refOptions"
      },
      {
        "key": "fetchOptionsLazy",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "defaultValue",
        "type": "expression",
        "optional": true,
        "returnType": "String"
      },
      {
        "key": "filterable",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "multiSelect",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "emptyOptionCaption",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "None"
      },
      {
        "key": "clearable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "selectedItemsStyle",
        "type": "enumeration",
        "defaultValue": "text",
        "enumerationValues": [
          "text",
          "boxes"
        ]
      },
      {
        "key": "selectionMethod",
        "type": "enumeration",
        "defaultValue": "checkbox",
        "enumerationValues": [
          "checkbox",
          "rowClick"
        ]
      },
      {
        "key": "valueAttribute",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "onChange",
        "type": "action",
        "optional": true
      },
      {
        "key": "ariaLabel",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "emptySelectionCaption",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Select"
      },
      {
        "key": "filterInputPlaceholderCaption",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Search"
      }
    ]
  },
  "com.mendix.widget.web.gallery.Gallery": {
    "id": "com.mendix.widget.web.gallery.Gallery",
    "name": "Gallery",
    "version": "3.9.0",
    "package": "com.mendix.widget.web.Gallery.mpk",
    "systemProperties": [],
    "properties": [
      {
        "key": "filtersPlaceholder",
        "type": "widgets",
        "optional": true
      },
      {
        "key": "content",
        "type": "widgets",
        "dataSource": "datasource",
        "optional": true
      },
      {
        "key": "datasource",
        "type": "datasource",
        "isList": true
      },
      {
        "key": "refreshInterval",
        "type": "integer",
        "defaultValue": "0"
      },
      {
        "key": "desktopItems",
        "type": "integer",
        "defaultValue": "1"
      },
      {
        "key": "tabletItems",
        "type": "integer",
        "defaultValue": "1"
      },
      {
        "key": "phoneItems",
        "type": "integer",
        "defaultValue": "1"
      },
      {
        "key": "onClickTrigger",
        "type": "enumeration",
        "defaultValue": "single",
        "enumerationValues": [
          "single",
          "double"
        ]
      },
      {
        "key": "onClick",
        "type": "action",
        "dataSource": "datasource",
        "optional": true
      },
      {
        "key": "onSelectionChange",
        "type": "action",
        "optional": true
      },
      {
        "key": "itemSelection",
        "type": "selection",
        "dataSource": "datasource",
        "selectionTypes": [
          "None",
          "Single",
          "Multi"
        ]
      },
      {
        "key": "autoSelect",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "itemSelectionMode",
        "type": "enumeration",
        "defaultValue": "clear",
        "enumerationValues": [
          "toggle",
          "clear"
        ]
      },
      {
        "key": "keepSelection",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "selectionCountPosition",
        "type": "enumeration",
        "defaultValue": "bottom",
        "enumerationValues": [
          "top",
          "bottom",
          "off"
        ]
      },
      {
        "key": "loadingType",
        "type": "enumeration",
        "defaultValue": "spinner",
        "enumerationValues": [
          "spinner",
          "skeleton"
        ]
      },
      {
        "key": "refreshIndicator",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "pageSize",
        "type": "integer",
        "defaultValue": "20"
      },
      {
        "key": "pagination",
        "type": "enumeration",
        "defaultValue": "buttons",
        "enumerationValues": [
          "buttons",
          "virtualScrolling",
          "loadMore"
        ]
      },
      {
        "key": "useCustomPagination",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "customPagination",
        "type": "widgets",
        "optional": true
      },
      {
        "key": "showPagingButtons",
        "type": "enumeration",
        "defaultValue": "always",
        "enumerationValues": [
          "always",
          "auto"
        ]
      },
      {
        "key": "showTotalCount",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "pagingPosition",
        "type": "enumeration",
        "defaultValue": "bottom",
        "enumerationValues": [
          "bottom",
          "top",
          "both"
        ]
      },
      {
        "key": "loadMoreButtonCaption",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Load More"
      },
      {
        "key": "dynamicPageSize",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "dynamicPage",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "totalCountValue",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "dynamicItemCount",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "showEmptyPlaceholder",
        "type": "enumeration",
        "defaultValue": "none",
        "enumerationValues": [
          "none",
          "custom"
        ]
      },
      {
        "key": "emptyPlaceholder",
        "type": "widgets",
        "optional": true
      },
      {
        "key": "itemClass",
        "type": "expression",
        "dataSource": "datasource",
        "optional": true,
        "returnType": "String"
      },
      {
        "key": "stateStorageType",
        "type": "enumeration",
        "defaultValue": "attribute",
        "enumerationValues": [
          "attribute",
          "localStorage"
        ]
      },
      {
        "key": "stateStorageAttr",
        "type": "attribute",
        "optional": true,
        "onChange": "onConfigurationChange"
      },
      {
        "key": "onConfigurationChange",
        "type": "action",
        "optional": true
      },
      {
        "key": "storeFilters",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "storeSort",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "filterSectionTitle",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "emptyMessageTitle",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "ariaLabelListBox",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "ariaLabelItem",
        "type": "textTemplate",
        "dataSource": "datasource",
        "optional": true
      },
      {
        "key": "selectedCountTemplateSingular",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "%d item selected"
      },
      {
        "key": "selectedCountTemplatePlural",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "%d items selected"
      },
      {
        "key": "clearSelectionButtonLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Clear selection"
      }
    ]
  },
  "com.mendix.widget.web.combobox.Combobox": {
    "id": "com.mendix.widget.web.combobox.Combobox",
    "name": "Combo box",
    "version": "2.7.1",
    "package": "com.mendix.widget.web.Combobox.mpk",
    "systemProperties": [
      "Label",
      "Visibility",
      "Editability"
    ],
    "properties": [
      {
        "key": "source",
        "type": "enumeration",
        "defaultValue": "context",
        "enumerationValues": [
          "context",
          "database",
          "static"
        ]
      },
      {
        "key": "optionsSourceType",
        "type": "enumeration",
        "defaultValue": "association",
        "enumerationValues": [
          "association",
          "enumeration",
          "boolean"
        ]
      },
      {
        "key": "attributeEnumeration",
        "type": "attribute"
      },
      {
        "key": "attributeBoolean",
        "type": "attribute"
      },
      {
        "key": "optionsSourceDatabaseDataSource",
        "type": "datasource",
        "isList": true,
        "optional": true
      },
      {
        "key": "optionsSourceDatabaseItemSelection",
        "type": "selection",
        "dataSource": "optionsSourceDatabaseDataSource",
        "onChange": "onChangeDatabaseEvent",
        "selectionTypes": [
          "Single",
          "Multi"
        ]
      },
      {
        "key": "optionsSourceAssociationCaptionType",
        "type": "enumeration",
        "defaultValue": "attribute",
        "enumerationValues": [
          "attribute",
          "expression"
        ]
      },
      {
        "key": "optionsSourceDatabaseCaptionType",
        "type": "enumeration",
        "defaultValue": "attribute",
        "enumerationValues": [
          "attribute",
          "expression"
        ]
      },
      {
        "key": "optionsSourceAssociationCaptionAttribute",
        "type": "attribute",
        "dataSource": "optionsSourceAssociationDataSource"
      },
      {
        "key": "optionsSourceDatabaseCaptionAttribute",
        "type": "attribute",
        "dataSource": "optionsSourceDatabaseDataSource"
      },
      {
        "key": "optionsSourceAssociationCaptionExpression",
        "type": "expression",
        "dataSource": "optionsSourceAssociationDataSource",
        "returnType": "String"
      },
      {
        "key": "optionsSourceDatabaseCaptionExpression",
        "type": "expression",
        "dataSource": "optionsSourceDatabaseDataSource",
        "returnType": "String"
      },
      {
        "key": "optionsSourceDatabaseValueAttribute",
        "type": "attribute",
        "dataSource": "optionsSourceDatabaseDataSource"
      },
      {
        "key": "databaseAttributeString",
        "type": "attribute",
        "optional": true
      },
      {
        "key": "attributeAssociation",
        "type": "association",
        "selectableObjects": "optionsSourceAssociationDataSource"
      },
      {
        "key": "optionsSourceAssociationDataSource",
        "type": "datasource",
        "isList": true,
        "optional": true
      },
      {
        "key": "staticAttribute",
        "type": "attribute"
      },
      {
        "key": "optionsSourceStaticDataSource",
        "type": "object",
        "isList": true,
        "properties": [
          {
            "key": "staticDataSourceValue",
            "type": "expression",
            "returnType": "assignableTo:../staticAttribute"
          },
          {
            "key": "staticDataSourceCustomContent",
            "type": "widgets"
          },
          {
            "key": "staticDataSourceCaption",
            "type": "textTemplate"
          }
        ]
      },
      {
        "key": "emptyOptionText",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "noOptionsText",
        "type": "textTemplate",
        "optional": true
      },
      {
        "key": "clearable",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "optionsSourceAssociationCustomContentType",
        "type": "enumeration",
        "defaultValue": "no",
        "enumerationValues": [
          "yes",
          "listItem",
          "no"
        ]
      },
      {
        "key": "optionsSourceAssociationCustomContent",
        "type": "widgets",
        "dataSource": "optionsSourceAssociationDataSource"
      },
      {
        "key": "optionsSourceDatabaseCustomContentType",
        "type": "enumeration",
        "defaultValue": "no",
        "enumerationValues": [
          "yes",
          "listItem",
          "no"
        ]
      },
      {
        "key": "optionsSourceDatabaseCustomContent",
        "type": "widgets",
        "dataSource": "optionsSourceDatabaseDataSource"
      },
      {
        "key": "staticDataSourceCustomContentType",
        "type": "enumeration",
        "defaultValue": "no",
        "enumerationValues": [
          "yes",
          "listItem",
          "no"
        ]
      },
      {
        "key": "showFooter",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "menuFooterContent",
        "type": "widgets",
        "optional": true
      },
      {
        "key": "selectionMethod",
        "type": "enumeration",
        "defaultValue": "checkbox",
        "enumerationValues": [
          "checkbox",
          "rowclick"
        ]
      },
      {
        "key": "selectedItemsStyle",
        "type": "enumeration",
        "defaultValue": "text",
        "enumerationValues": [
          "text",
          "boxes"
        ]
      },
      {
        "key": "selectAllButton",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "selectAllButtonCaption",
        "type": "textTemplate",
        "defaultText": "Select all"
      },
      {
        "key": "customEditability",
        "type": "enumeration",
        "defaultValue": "default",
        "enumerationValues": [
          "default",
          "never",
          "conditionally"
        ]
      },
      {
        "key": "customEditabilityExpression",
        "type": "expression",
        "defaultValue": "false",
        "returnType": "Boolean"
      },
      {
        "key": "readOnlyStyle",
        "type": "enumeration",
        "defaultValue": "text",
        "enumerationValues": [
          "bordered",
          "text"
        ]
      },
      {
        "key": "onChangeEvent",
        "type": "action",
        "optional": true
      },
      {
        "key": "onChangeDatabaseEvent",
        "type": "action",
        "optional": true
      },
      {
        "key": "onEnterEvent",
        "type": "action",
        "optional": true
      },
      {
        "key": "onLeaveEvent",
        "type": "action",
        "optional": true
      },
      {
        "key": "onChangeFilterInputEvent",
        "type": "action",
        "optional": true
      },
      {
        "key": "ariaRequired",
        "type": "expression",
        "defaultValue": "false",
        "returnType": "Boolean"
      },
      {
        "key": "ariaLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Combo box"
      },
      {
        "key": "clearButtonAriaLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Clear selection"
      },
      {
        "key": "removeValueAriaLabel",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Remove value"
      },
      {
        "key": "a11ySelectedValue",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Selected value:"
      },
      {
        "key": "a11yOptionsAvailable",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Number of options available:"
      },
      {
        "key": "a11yInstructions",
        "type": "textTemplate",
        "optional": true,
        "defaultText": "Use up and down arrow keys to navigate. Press Enter or Space Bar keys to select."
      },
      {
        "key": "lazyLoading",
        "type": "boolean",
        "defaultValue": "true"
      },
      {
        "key": "loadingType",
        "type": "enumeration",
        "defaultValue": "spinner",
        "enumerationValues": [
          "spinner",
          "skeleton"
        ]
      },
      {
        "key": "selectedItemsSorting",
        "type": "enumeration",
        "defaultValue": "none",
        "enumerationValues": [
          "caption",
          "none"
        ]
      },
      {
        "key": "filterType",
        "type": "enumeration",
        "defaultValue": "contains",
        "enumerationValues": [
          "contains",
          "containsExact",
          "startsWith",
          "none"
        ]
      },
      {
        "key": "filterInputDebounceInterval",
        "type": "integer",
        "defaultValue": "200"
      }
    ]
  },
  "itvisors.keyboardshortcut.KeyboardShortcut": {
    "id": "itvisors.keyboardshortcut.KeyboardShortcut",
    "name": "Keyboard Shortcut",
    "version": "2.2.0",
    "package": "itvisors.KeyboardShortcut.mpk",
    "systemProperties": [],
    "properties": [
      {
        "key": "shortcuts",
        "type": "object",
        "isList": true,
        "properties": [
          {
            "key": "action",
            "type": "action",
            "optional": true
          },
          {
            "key": "showProgressBar",
            "type": "boolean",
            "defaultValue": "false"
          },
          {
            "key": "useCode",
            "type": "boolean",
            "defaultValue": "true"
          },
          {
            "key": "code",
            "type": "string",
            "optional": true
          },
          {
            "key": "key",
            "type": "string",
            "optional": true
          },
          {
            "key": "altKey",
            "type": "boolean",
            "defaultValue": "false"
          },
          {
            "key": "ctrlKey",
            "type": "boolean",
            "defaultValue": "false"
          },
          {
            "key": "shiftKey",
            "type": "boolean",
            "defaultValue": "false"
          }
        ]
      },
      {
        "key": "disableOnInputFocus",
        "type": "boolean",
        "defaultValue": "false"
      },
      {
        "key": "disableOnPopupOpen",
        "type": "boolean",
        "defaultValue": "false"
      }
    ]
  }
};
