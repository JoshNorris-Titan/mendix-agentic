/**
 * The four data-grid filter widgets — Text, Number, Date and Drop-down filter
 * (com.mendix.widget.web.datagrid{text,number,date,dropdown}filter, 3.11.2 / 3.9.0 / 3.11.2 /
 * 3.11.2). Each RENDERS THE REAL WIDGET from deployment/web/widgets/…, with the props the compiled
 * page gives it (./adapter.ts).
 *
 * WIRING — exactly the client's: a filter finds its grid or gallery through the filter context the
 * widgets share on `window["com.mendix.widgets.web.filterable.filterContext.v2"]` (a React context
 * the first widget module to load creates). The real Datagrid / Gallery provides it around its
 * column headers and its header placeholder, so a filter placed there — a Datagrid column's
 * `filter`, a Gallery's `filtersPlaceholder` — is wired with no help from the mirror.
 * "auto" filters take their attribute from the column (Datagrid); "linked" ones read their own
 * `attr` / `attributes`, which the compiled page passes as attribute METADATA (type, universe,
 * formatter — no values): the adapter does the same for an attribute bound to `linkedDs` when the
 * model does not set `linkedDs`.
 *
 * Props: universal ones, plus one per property of the model's `object` (./model-props.ts), e.g.
 * `attrChoice`, `attributes` (`[{ attribute: "Main.Timesheet.StartDate" }]`), `attr`
 * ("Main.Timesheet.Status"), `defaultFilter`, `placeholder` and the other caption texts.
 * `tabIndex` is passed when non-zero.
 */
import RealDateFilter from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagriddatefilter/DatagridDateFilter.mjs";
import RealDropdownFilter from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagriddropdownfilter/DatagridDropdownFilter.mjs";
import RealNumberFilter from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagridnumberfilter/DatagridNumberFilter.mjs";
import RealTextFilter from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagridtextfilter/DatagridTextFilter.mjs";
import type { ReactNode } from "react";
import { useUniversal, type UniversalProps } from "../universal.ts";
import { modelPropNames, usePluggableProps } from "./adapter.ts";
import type {
  DatagridDateFilterModelProps,
  DatagridDropdownFilterModelProps,
  DatagridNumberFilterModelProps,
  DatagridTextFilterModelProps,
} from "./model-props.ts";

export const TEXT_FILTER_WIDGET_ID = "com.mendix.widget.web.datagridtextfilter.DatagridTextFilter";
export const NUMBER_FILTER_WIDGET_ID = "com.mendix.widget.web.datagridnumberfilter.DatagridNumberFilter";
export const DATE_FILTER_WIDGET_ID = "com.mendix.widget.web.datagriddatefilter.DatagridDateFilter";
export const DROPDOWN_FILTER_WIDGET_ID = "com.mendix.widget.web.datagriddropdownfilter.DatagridDropdownFilter";

const TEXT_NAMES = modelPropNames(TEXT_FILTER_WIDGET_ID);
const NUMBER_NAMES = modelPropNames(NUMBER_FILTER_WIDGET_ID);
const DATE_NAMES = modelPropNames(DATE_FILTER_WIDGET_ID);
const DROPDOWN_NAMES = modelPropNames(DROPDOWN_FILTER_WIDGET_ID);

export interface DatagridTextFilterProps extends UniversalProps, DatagridTextFilterModelProps {
  tabIndex?: number;
}
export interface DatagridNumberFilterProps extends UniversalProps, DatagridNumberFilterModelProps {
  tabIndex?: number;
}
export interface DatagridDateFilterProps extends UniversalProps, DatagridDateFilterModelProps {
  tabIndex?: number;
}
export interface DatagridDropdownFilterProps extends UniversalProps, DatagridDropdownFilterModelProps {
  tabIndex?: number;
}

export function DatagridTextFilter(props: DatagridTextFilterProps): ReactNode {
  const u = useUniversal(props, TEXT_FILTER_WIDGET_ID);
  const real = usePluggableProps(TEXT_FILTER_WIDGET_ID, props, u, TEXT_NAMES);
  return real ? <RealTextFilter {...real} /> : null;
}

export function DatagridNumberFilter(props: DatagridNumberFilterProps): ReactNode {
  const u = useUniversal(props, NUMBER_FILTER_WIDGET_ID);
  const real = usePluggableProps(NUMBER_FILTER_WIDGET_ID, props, u, NUMBER_NAMES);
  return real ? <RealNumberFilter {...real} /> : null;
}

export function DatagridDateFilter(props: DatagridDateFilterProps): ReactNode {
  const u = useUniversal(props, DATE_FILTER_WIDGET_ID);
  const real = usePluggableProps(DATE_FILTER_WIDGET_ID, props, u, DATE_NAMES);
  return real ? <RealDateFilter {...real} /> : null;
}

export function DatagridDropdownFilter(props: DatagridDropdownFilterProps): ReactNode {
  const u = useUniversal(props, DROPDOWN_FILTER_WIDGET_ID);
  const real = usePluggableProps(DROPDOWN_FILTER_WIDGET_ID, props, u, DROPDOWN_NAMES);
  return real ? <RealDropdownFilter {...real} /> : null;
}
