/**
 * S8 — the tier-2 composites (contract §4): Datagrid and its four filters, Gallery, Combobox.
 *
 * Each RENDERS THE REAL PLUGGABLE WIDGET (the checkout's deployment/web/widgets/…/*.mjs) — the model
 * controls only the root and its classes, everything inside is the widget's — and the component is
 * the ADAPTER: model props (named after the model's `object` keys, as the translator seeds them)
 * + S4's sample data → exactly the runtime props the compiled page gives the widget
 * (./adapter.ts, ./values.ts; the property definitions come from each widget's own XML,
 * ./definitions.ts). Golden-tested in test/S8/ against the real widget fed the compiled page's props.
 *
 * What the composites do NOT reproduce:
 * - export, personalization storage, `reload` / refresh intervals;
 * - `has-error` on a Combobox's group (its validation message itself is shown).
 * Paging, "Load more", sorting and selection DO work: the list and the selection are React state.
 * Since M5 P1 a filter FILTERS (the list's condition goes to DataResolver.list, src/data/filter.ts),
 * a Combobox's choice writes its association, and an action runs (./values.ts → the setters).
 */
export { Datagrid, DATAGRID_WIDGET_ID, type DatagridProps } from "./Datagrid.tsx";
export { Gallery, GALLERY_WIDGET_ID, type GalleryProps } from "./Gallery.tsx";
export { Combobox, COMBOBOX_WIDGET_ID, type ComboboxProps } from "./Combobox.tsx";
export {
  DatagridTextFilter,
  DatagridNumberFilter,
  DatagridDateFilter,
  DatagridDropdownFilter,
  TEXT_FILTER_WIDGET_ID,
  NUMBER_FILTER_WIDGET_ID,
  DATE_FILTER_WIDGET_ID,
  DROPDOWN_FILTER_WIDGET_ID,
  type DatagridTextFilterProps,
  type DatagridNumberFilterProps,
  type DatagridDateFilterProps,
  type DatagridDropdownFilterProps,
} from "./filters.tsx";
export { KeyboardShortcut, type KeyboardShortcutProps, type KeyboardShortcutEntry } from "./KeyboardShortcut.tsx";
export { definitionOf, modelPropNames, propName, modelKey, usePluggableProps, type PluggableOptions } from "./adapter.ts";
export { WIDGET_DEFINITIONS } from "./definitions.ts";
export type { PropertyDefinition, WidgetDefinition } from "./definition-types.ts";
export type {
  DatagridModelProps,
  GalleryModelProps,
  ComboboxModelProps,
  DatagridTextFilterModelProps,
  DatagridNumberFilterModelProps,
  DatagridDateFilterModelProps,
  DatagridDropdownFilterModelProps,
} from "./model-props.ts";
