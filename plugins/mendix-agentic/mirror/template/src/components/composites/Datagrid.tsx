/**
 * Datagrid — the *Data grid 2* pluggable widget (com.mendix.widget.web.datagrid.Datagrid 3.11.2).
 * Contract §4 (tier 2): the model controls the root `.widget-datagrid` and its classes; the tree
 * inside is the widget's own, so the mirror RENDERS THE REAL WIDGET —
 * deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs — with the props the compiled
 * page would give it, built by ./adapter.ts from the model props and S4's sample data.
 *
 *   <Datagrid name="dataGrid2_1" datasource={…} columns={[{ showContentAs: "attribute",
 *     attribute: "Shop.Product.Name", header: "Name", filter: <DatagridTextFilter …/>, … }]}
 *     filtersPlaceholder={<ActionButton …/>} pageSize={20} … />
 *
 * Props: universal ones, plus one per property of the model's `object` (./model-props.ts):
 * `datasource` (the model's data-source JSON), `columns` (per column: `attribute` a qualified
 * attribute name, `content` the custom-content widgets — rendered per row with the row as their
 * object — `filter` the column's filter widgets, `header` / `tooltip` / `dynamicText` /
 * `exportValue` captions, `visible` / `columnClass` expression sources, the rest as the model
 * stores them), `filtersPlaceholder` (header widgets — they see the ENCLOSING object),
 * `emptyPlaceholder`, `onClick`, selection, paging, personalization and the caption texts.
 * `tabIndex` is the widget's Tab index (passed when non-zero).
 *
 * Not reproduced: export and personalization storage (./values.ts). A column filter filters the
 * rows (M5 P1: the list's filter is applied, src/data/filter.ts).
 */
import RealDatagrid from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs";
import type { ReactNode } from "react";
import { useUniversal, type UniversalProps } from "../universal.ts";
import { modelPropNames, usePluggableProps } from "./adapter.ts";
import type { DatagridModelProps } from "./model-props.ts";

export const DATAGRID_WIDGET_ID = "com.mendix.widget.web.datagrid.Datagrid";
const NAMES = modelPropNames(DATAGRID_WIDGET_ID);

export interface DatagridProps extends UniversalProps, DatagridModelProps {
  /** *Tab index*. */
  tabIndex?: number;
}

export function Datagrid(props: DatagridProps): ReactNode {
  const u = useUniversal(props, DATAGRID_WIDGET_ID);
  const real = usePluggableProps(DATAGRID_WIDGET_ID, props, u, NAMES);
  return real ? <RealDatagrid {...real} /> : null;
}
