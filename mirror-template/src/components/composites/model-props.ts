/**
 * GENERATED — do not edit. The model props of each composite: one prop per property of the widget's
 * `object` (its widget XML, ./definitions.ts), named after the model key with a text template's
 * `ct:` dropped, typed as the translator seeds it (adapter.ts → PROPS IN). Every prop is optional:
 * the model has no key for a property added by a later widget version, and the page compiler then
 * uses the XML default (so does the adapter). Enumerations are the XML's value keys.
 * Regenerate with test/S8/definitions.test.ts (see ./definitions.ts).
 */
import type { ReactNode } from "react";
import type { ModelJson } from "../../context.ts";
import type { Caption } from "../caption.ts";

/**
 * An *attribute* property: the qualified attribute name, or — when the model reads the attribute
 * over association steps (`Assignment_Project/Project.Name`, M5 §3i's indirect `AttributeRef`) —
 * the name with those steps, which the resolver follows from the object in scope.
 */
export type AttributeProp = string | { attribute: string; entityRef: ModelJson };

/** Data grid 2 3.11.2 (com.mendix.widget.web.datagrid.Datagrid). */
export interface DatagridModelProps {
  datasource?: ModelJson;
  refreshInterval?: number;
  columns?: ReadonlyArray<{
    showContentAs?: "attribute" | "dynamicText" | "customContent";
    attribute?: AttributeProp;
    content?: ReactNode;
    dynamicText?: Caption;
    exportValue?: Caption;
    exportType?: "default" | "number" | "date" | "boolean";
    exportNumberFormat?: string;
    exportDateFormat?: string;
    header?: Caption;
    tooltip?: Caption;
    filter?: ReactNode;
    visible?: string;
    sortable?: boolean;
    resizable?: boolean;
    draggable?: boolean;
    hidable?: "yes" | "hidden" | "no";
    allowEventPropagation?: boolean;
    width?: "autoFill" | "autoFit" | "manual";
    minWidth?: "auto" | "minContent" | "manual";
    minWidthLimit?: number;
    size?: number;
    alignment?: "left" | "center" | "right";
    columnClass?: string;
    wrapText?: boolean;
  }>;
  columnsFilterable?: boolean;
  onClickTrigger?: "single" | "double";
  onClick?: ModelJson;
  onSelectionChange?: ModelJson;
  filtersPlaceholder?: ReactNode;
  itemSelection?: "None" | "Single" | "Multi";
  itemSelectionMethod?: "checkbox" | "rowClick";
  autoSelect?: boolean;
  itemSelectionMode?: "toggle" | "clear";
  showSelectAllToggle?: boolean;
  enableSelectAll?: boolean;
  keepSelection?: boolean;
  selectionCounterPosition?: "top" | "bottom" | "off";
  loadingType?: "spinner" | "skeleton";
  refreshIndicator?: boolean;
  pageSize?: number;
  pagination?: "buttons" | "virtualScrolling" | "loadMore";
  useCustomPagination?: boolean;
  customPagination?: ReactNode;
  showPagingButtons?: "always" | "auto";
  showNumberOfRows?: boolean;
  pagingPosition?: "bottom" | "top" | "both";
  loadMoreButtonCaption?: Caption;
  dynamicPageSize?: AttributeProp;
  dynamicPage?: AttributeProp;
  totalCountValue?: AttributeProp;
  dynamicItemCount?: AttributeProp;
  showEmptyPlaceholder?: "none" | "custom";
  emptyPlaceholder?: ReactNode;
  rowClass?: string;
  customRowKey?: string;
  columnsSortable?: boolean;
  columnsResizable?: boolean;
  columnsDraggable?: boolean;
  columnsHidable?: boolean;
  configurationStorageType?: "attribute" | "localStorage";
  configurationAttribute?: AttributeProp;
  storeFiltersInPersonalization?: boolean;
  onConfigurationChange?: ModelJson;
  filterSectionTitle?: Caption;
  exportDialogLabel?: Caption;
  cancelExportLabel?: Caption;
  selectRowLabel?: Caption;
  selectAllRowsLabel?: Caption;
  singleSelectionColumnLabel?: Caption;
  selectingAllLabel?: Caption;
  cancelSelectionLabel?: Caption;
  selectedCountTemplateSingular?: Caption;
  selectedCountTemplatePlural?: Caption;
  selectAllText?: Caption;
  selectAllTemplate?: Caption;
  allSelectedText?: Caption;
  clearSelectionButtonLabel?: Caption;
}

/** Text filter 3.11.2 (com.mendix.widget.web.datagridtextfilter.DatagridTextFilter). */
export interface DatagridTextFilterModelProps {
  attrChoice?: "auto" | "linked";
  linkedDs?: ModelJson;
  attributes?: ReadonlyArray<{
    attribute?: AttributeProp;
  }>;
  defaultValue?: string;
  defaultFilter?: "contains" | "startsWith" | "endsWith" | "greater" | "greaterEqual" | "equal" | "notEqual" | "smaller" | "smallerEqual" | "empty" | "notEmpty";
  placeholder?: Caption;
  adjustable?: boolean;
  delay?: number;
  valueAttribute?: AttributeProp;
  onChange?: ModelJson;
  screenReaderButtonCaption?: Caption;
  screenReaderInputCaption?: Caption;
}

/** Number filter 3.9.0 (com.mendix.widget.web.datagridnumberfilter.DatagridNumberFilter). */
export interface DatagridNumberFilterModelProps {
  attrChoice?: "auto" | "linked";
  linkedDs?: ModelJson;
  attributes?: ReadonlyArray<{
    attribute?: AttributeProp;
  }>;
  defaultValue?: string;
  defaultFilter?: "greater" | "greaterEqual" | "equal" | "notEqual" | "smaller" | "smallerEqual" | "empty" | "notEmpty";
  placeholder?: Caption;
  adjustable?: boolean;
  delay?: number;
  valueAttribute?: AttributeProp;
  onChange?: ModelJson;
  screenReaderButtonCaption?: Caption;
  screenReaderInputCaption?: Caption;
}

/** Date filter 3.11.2 (com.mendix.widget.web.datagriddatefilter.DatagridDateFilter). */
export interface DatagridDateFilterModelProps {
  attrChoice?: "auto" | "linked";
  linkedDs?: ModelJson;
  attributes?: ReadonlyArray<{
    attribute?: AttributeProp;
  }>;
  defaultValue?: string;
  defaultStartDate?: string;
  defaultEndDate?: string;
  defaultFilter?: "between" | "greater" | "greaterEqual" | "equal" | "notEqual" | "smaller" | "smallerEqual" | "empty" | "notEmpty";
  placeholder?: Caption;
  adjustable?: boolean;
  valueAttribute?: AttributeProp;
  startDateAttribute?: AttributeProp;
  endDateAttribute?: AttributeProp;
  onChange?: ModelJson;
  screenReaderButtonCaption?: Caption;
  screenReaderCalendarCaption?: Caption;
  screenReaderInputCaption?: Caption;
}

/** Drop-down filter 3.11.2 (com.mendix.widget.web.datagriddropdownfilter.DatagridDropdownFilter). */
export interface DatagridDropdownFilterModelProps {
  baseType?: "attr" | "ref";
  linkedDs?: ModelJson;
  attrChoice?: "auto" | "linked";
  attr?: AttributeProp;
  auto?: boolean;
  filterOptions?: ReadonlyArray<{
    caption?: Caption;
    value?: string;
  }>;
  refEntity?: ModelJson;
  refOptions?: ModelJson;
  refCaptionSource?: "attr" | "exp";
  refCaption?: AttributeProp;
  refCaptionExp?: string;
  refSearchAttr?: AttributeProp;
  fetchOptionsLazy?: boolean;
  defaultValue?: string;
  filterable?: boolean;
  multiSelect?: boolean;
  emptyOptionCaption?: Caption;
  clearable?: boolean;
  selectedItemsStyle?: "text" | "boxes";
  selectionMethod?: "checkbox" | "rowClick";
  valueAttribute?: AttributeProp;
  onChange?: ModelJson;
  ariaLabel?: Caption;
  emptySelectionCaption?: Caption;
  filterInputPlaceholderCaption?: Caption;
}

/** Gallery 3.9.0 (com.mendix.widget.web.gallery.Gallery). */
export interface GalleryModelProps {
  filtersPlaceholder?: ReactNode;
  content?: ReactNode;
  datasource?: ModelJson;
  refreshInterval?: number;
  desktopItems?: number;
  tabletItems?: number;
  phoneItems?: number;
  onClickTrigger?: "single" | "double";
  onClick?: ModelJson;
  onSelectionChange?: ModelJson;
  itemSelection?: "None" | "Single" | "Multi";
  autoSelect?: boolean;
  itemSelectionMode?: "toggle" | "clear";
  keepSelection?: boolean;
  selectionCountPosition?: "top" | "bottom" | "off";
  loadingType?: "spinner" | "skeleton";
  refreshIndicator?: boolean;
  pageSize?: number;
  pagination?: "buttons" | "virtualScrolling" | "loadMore";
  useCustomPagination?: boolean;
  customPagination?: ReactNode;
  showPagingButtons?: "always" | "auto";
  showTotalCount?: boolean;
  pagingPosition?: "bottom" | "top" | "both";
  loadMoreButtonCaption?: Caption;
  dynamicPageSize?: AttributeProp;
  dynamicPage?: AttributeProp;
  totalCountValue?: AttributeProp;
  dynamicItemCount?: AttributeProp;
  showEmptyPlaceholder?: "none" | "custom";
  emptyPlaceholder?: ReactNode;
  itemClass?: string;
  stateStorageType?: "attribute" | "localStorage";
  stateStorageAttr?: AttributeProp;
  onConfigurationChange?: ModelJson;
  storeFilters?: boolean;
  storeSort?: boolean;
  filterSectionTitle?: Caption;
  emptyMessageTitle?: Caption;
  ariaLabelListBox?: Caption;
  ariaLabelItem?: Caption;
  selectedCountTemplateSingular?: Caption;
  selectedCountTemplatePlural?: Caption;
  clearSelectionButtonLabel?: Caption;
}

/** Combo box 2.7.1 (com.mendix.widget.web.combobox.Combobox). */
export interface ComboboxModelProps {
  source?: "context" | "database" | "static";
  optionsSourceType?: "association" | "enumeration" | "boolean";
  attributeEnumeration?: AttributeProp;
  attributeBoolean?: AttributeProp;
  optionsSourceDatabaseDataSource?: ModelJson;
  optionsSourceDatabaseItemSelection?: "None" | "Single" | "Multi";
  optionsSourceAssociationCaptionType?: "attribute" | "expression";
  optionsSourceDatabaseCaptionType?: "attribute" | "expression";
  optionsSourceAssociationCaptionAttribute?: AttributeProp;
  optionsSourceDatabaseCaptionAttribute?: AttributeProp;
  optionsSourceAssociationCaptionExpression?: string;
  optionsSourceDatabaseCaptionExpression?: string;
  optionsSourceDatabaseValueAttribute?: AttributeProp;
  databaseAttributeString?: AttributeProp;
  attributeAssociation?: ModelJson;
  optionsSourceAssociationDataSource?: ModelJson;
  staticAttribute?: AttributeProp;
  optionsSourceStaticDataSource?: ReadonlyArray<{
    staticDataSourceValue?: string;
    staticDataSourceCustomContent?: ReactNode;
    staticDataSourceCaption?: Caption;
  }>;
  emptyOptionText?: Caption;
  noOptionsText?: Caption;
  clearable?: boolean;
  optionsSourceAssociationCustomContentType?: "yes" | "listItem" | "no";
  optionsSourceAssociationCustomContent?: ReactNode;
  optionsSourceDatabaseCustomContentType?: "yes" | "listItem" | "no";
  optionsSourceDatabaseCustomContent?: ReactNode;
  staticDataSourceCustomContentType?: "yes" | "listItem" | "no";
  showFooter?: boolean;
  menuFooterContent?: ReactNode;
  selectionMethod?: "checkbox" | "rowclick";
  selectedItemsStyle?: "text" | "boxes";
  selectAllButton?: boolean;
  selectAllButtonCaption?: Caption;
  customEditability?: "default" | "never" | "conditionally";
  customEditabilityExpression?: string;
  readOnlyStyle?: "bordered" | "text";
  onChangeEvent?: ModelJson;
  onChangeDatabaseEvent?: ModelJson;
  onEnterEvent?: ModelJson;
  onLeaveEvent?: ModelJson;
  onChangeFilterInputEvent?: ModelJson;
  ariaRequired?: string;
  ariaLabel?: Caption;
  clearButtonAriaLabel?: Caption;
  removeValueAriaLabel?: Caption;
  a11ySelectedValue?: Caption;
  a11yOptionsAvailable?: Caption;
  a11yInstructions?: Caption;
  lazyLoading?: boolean;
  loadingType?: "spinner" | "skeleton";
  selectedItemsSorting?: "caption" | "none";
  filterType?: "contains" | "containsExact" | "startsWith" | "none";
  filterInputDebounceInterval?: number;
}

/** Keyboard Shortcut 2.2.0 (itvisors.keyboardshortcut.KeyboardShortcut). */
export interface KeyboardShortcutModelProps {
  shortcuts?: ReadonlyArray<{
    action?: ModelJson;
    showProgressBar?: boolean;
    useCode?: boolean;
    code?: string;
    key?: string;
    altKey?: boolean;
    ctrlKey?: boolean;
    shiftKey?: boolean;
  }>;
  disableOnInputFocus?: boolean;
  disableOnPopupOpen?: boolean;
}
