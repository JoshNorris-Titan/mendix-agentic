/**
 * Stub props for the real Data grid 2 (deployment/web/widgets/…/datagrid/Datagrid.mjs), shaped
 * like the runtime values `asPluginWidgets` hands it — modelled on a compiled
 * account-overview page (its dataGrid21). Shared by the Vitest spike and the vite-dev
 * spike page, and a starting point for S8.
 */
import * as S from "../../golden/stubs.ts";

export const DATAGRID_ROWS: Record<string, string> = { "1": "Alice", "2": "Bob", "3": "Carol" };

export function datagridProps(name = "dataGrid21") {
  const items = S.objectItems(3);
  return {
    name,
    class: `mx-name-${name} table-hover`,
    tabIndex: 0,
    datasource: S.listValue(items, { limit: 20 }),
    refreshInterval: 0,
    columns: [
      {
        showContentAs: "attribute",
        attribute: S.listAttribute("attr-name", DATAGRID_ROWS),
        header: S.text("User name"),
        visible: S.dynamic(true),
        sortable: true,
        resizable: true,
        draggable: true,
        hidable: "yes",
        width: "autoFill",
        size: 1,
        alignment: "left",
        wrapText: false,
        minWidth: "auto",
        minWidthLimit: 100,
        allowEventPropagation: true,
        exportType: "default",
      },
    ],
    columnsFilterable: false,
    pageSize: 20,
    pagination: "buttons",
    pagingPosition: "bottom",
    showPagingButtons: "always",
    showEmptyPlaceholder: "none",
    columnsSortable: true,
    columnsResizable: true,
    columnsDraggable: true,
    columnsHidable: true,
    onClickTrigger: "single",
    itemSelectionMethod: "checkbox",
    itemSelectionMode: "clear",
    showSelectAllToggle: true,
    loadingType: "spinner",
    showNumberOfRows: false,
    // "attribute" storage needs a configurationAttribute; the stub has none.
    configurationStorageType: "localStorage",
    storeFiltersInPersonalization: true,
    enableSelectAll: false,
    keepSelection: false,
    selectionCounterPosition: "bottom",
    refreshIndicator: false,
    autoSelect: false,
    useCustomPagination: false,
    loadMoreButtonCaption: S.text("Load More"),
    selectRowLabel: S.text("Select row"),
    selectAllRowsLabel: S.text("Select all rows"),
    selectAllText: S.text("Select all rows in the data source"),
    selectAllTemplate: S.text("Select all %d rows in the data source"),
    allSelectedText: S.text("All %d rows selected."),
  };
}
