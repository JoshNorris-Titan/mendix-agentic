/**
 * Stub-props toolkit — the shapes the real Mendix widgets read at runtime, built by hand so a
 * widget can be rendered outside the Mendix client. S2/S3/S8 reuse this; treat the exported
 * signatures as a published contract.
 *
 * Typed against the official `mendix` 11.12.2 typings (the npm package of that name is types
 * only; at runtime the `mendix` specifier is aliased to the install's client package).
 * Enum values (ValueStatus, FormatterType) are written as their string values, because the
 * typings declare them as ambient enums that do not exist at runtime.
 *
 * Every factory takes an optional `overrides` object that is spread last, so a test can set any
 * field the default does not cover (e.g. `editable("x", { readOnly: true, validation: "Required" })`).
 */
import Big from "big.js";
import type {
  ActionValue,
  DynamicValue,
  EditableValue,
  GUID,
  ListActionValue,
  ListAttributeValue,
  ListExpressionValue,
  ListValue,
  ListWidgetValue,
  ObjectItem,
  SelectionMultiValue,
  SelectionSingleValue,
  WebIcon,
} from "mendix";
import type { ReactNode } from "react";

export type { Big };

/** The attribute value types the stubs support (Mendix: String/Enum, Boolean, DateTime, Decimal/Integer/Long). */
export type AttributeLike = string | boolean | Date | Big;

// ---------------------------------------------------------------------------------- scalars

/** A big.js decimal, from the same (deduped) big.js the widgets use. */
export function big(value: number | string): Big {
  return new Big(value);
}

// ---------------------------------------------------------------------------- DynamicValue

/** `{ status: "available", value }` — expressions, text templates, captions. */
export function dynamic<T>(value: T): DynamicValue<T> {
  return { status: "available", value } as unknown as DynamicValue<T>;
}

/** Shorthand for a caption / text-template value. */
export function text(value: string): DynamicValue<string> {
  return dynamic(value);
}

/** `{ status: "unavailable", value: undefined }`. */
export function unavailable<T>(): DynamicValue<T> {
  return { status: "unavailable", value: undefined } as unknown as DynamicValue<T>;
}

/** `{ status: "loading", value }` — value is the previous value, or undefined. */
export function loading<T>(value?: T): DynamicValue<T> {
  return { status: "loading", value } as unknown as DynamicValue<T>;
}

// ------------------------------------------------------------------------------ ActionValue

/** An executable action: `{ canExecute: true, isExecuting: false, execute(){} }`. */
export function action(overrides: Partial<Record<keyof ActionValue | "isAuthorized" | "disabledDuringExecution", unknown>> = {}): ActionValue {
  return {
    canExecute: true,
    isExecuting: false,
    isAuthorized: true,
    disabledDuringExecution: false,
    execute() {},
    ...overrides,
  } as unknown as ActionValue;
}

// ---------------------------------------------------------------------------- formatters

export interface StubFormatter<T> {
  /** undefined for a plain string formatter; "number" / "datetime" for the built-ins. */
  type?: "number" | "datetime";
  config?: Record<string, unknown>;
  format(value: T | undefined): string;
  parse(value: string): { valid: true; value?: T } | { valid: false };
  withConfig?(config: Record<string, unknown>): StubFormatter<T>;
  getFormatPlaceholder?(): string | undefined;
}

/** String formatter: identity. */
export function stringFormatter(): StubFormatter<string> {
  return {
    format: (v) => v ?? "",
    parse: (v) => ({ valid: true, value: v === "" ? undefined : v }),
  };
}

/** Number formatter over big.js. `format` uses `toFixed(decimalPrecision)` when set. */
export function numberFormatter(config: { groupDigits?: boolean; decimalPrecision?: number } = {}): StubFormatter<Big> {
  const cfg = { groupDigits: false, ...config };
  const self: StubFormatter<Big> = {
    type: "number",
    config: cfg,
    format: (v) => (v === undefined ? "" : cfg.decimalPrecision === undefined ? v.toString() : v.toFixed(cfg.decimalPrecision)),
    parse: (s) => {
      if (s === "") return { valid: true, value: undefined };
      try {
        return { valid: true, value: new Big(s) };
      } catch {
        return { valid: false };
      }
    },
    withConfig: (next) => numberFormatter(next as typeof config),
  };
  return self;
}

/** Date formatter: ISO date (yyyy-mm-dd) — enough for rendering; not Mendix's locale patterns. */
export function dateFormatter(): StubFormatter<Date> {
  const self: StubFormatter<Date> = {
    type: "datetime",
    config: { type: "date" },
    format: (v) => (v ? v.toISOString().slice(0, 10) : ""),
    parse: (s) => {
      if (s === "") return { valid: true, value: undefined };
      const d = new Date(s);
      return Number.isNaN(d.getTime()) ? { valid: false } : { valid: true, value: d };
    },
    withConfig: () => self,
    getFormatPlaceholder: () => "yyyy-mm-dd",
  };
  return self;
}

function defaultFormatterFor(value: unknown): StubFormatter<any> {
  if (value instanceof Big) return numberFormatter();
  if (value instanceof Date) return dateFormatter();
  return stringFormatter();
}

// ---------------------------------------------------------------------------- EditableValue

export interface EditableOverrides<T> {
  status?: "available" | "unavailable" | "loading";
  readOnly?: boolean;
  validation?: string;
  displayValue?: string;
  formatter?: StubFormatter<T>;
  universe?: T[];
  [extra: string]: unknown;
}

/**
 * An attribute value (`EditableValue`): value, displayValue (formatted), readOnly, validation,
 * and inert setters. The formatter defaults by value type: Big → number, Date → datetime, else string.
 * Core input widgets additionally read `formatter.type` / `withConfig` — present on the number
 * and date formatters.
 */
export function editable<T extends AttributeLike = string>(
  value: T | undefined,
  overrides: EditableOverrides<T> = {},
): EditableValue<T> {
  const formatter = overrides.formatter ?? defaultFormatterFor(value);
  const displayValue =
    overrides.displayValue ?? (typeof value === "boolean" ? String(value) : formatter.format(value as never));
  return {
    status: "available",
    readOnly: false,
    value,
    displayValue,
    validation: undefined,
    formatter,
    universe: undefined,
    isList: false,
    setValidator() {},
    setValue() {},
    setTextValue() {},
    setFormatter() {},
    ...overrides,
  } as unknown as EditableValue<T>;
}

// -------------------------------------------------------------------------- list data

/** An ObjectItem with a GUID-branded id. */
export function objectItem(id: string | number): ObjectItem {
  return { id: String(id) as GUID };
}

/** `n` object items with ids "1".."n". */
export function objectItems(n: number): ObjectItem[] {
  return Array.from({ length: n }, (_, i) => objectItem(i + 1));
}

export interface ListOverrides {
  status?: "available" | "unavailable" | "loading";
  offset?: number;
  limit?: number;
  totalCount?: number;
  hasMoreItems?: boolean;
  [extra: string]: unknown;
}

/** A `ListValue` over fixed items. Setters are inert (the list never reloads). */
export function listValue(items: ObjectItem[], overrides: ListOverrides = {}): ListValue {
  return {
    status: "available",
    items,
    offset: 0,
    limit: Number.POSITIVE_INFINITY,
    totalCount: items.length,
    hasMoreItems: false,
    sortOrder: [],
    filter: undefined,
    setOffset() {},
    setLimit() {},
    setSortOrder() {},
    setFilter() {},
    requestTotalCount() {},
    reload() {},
    ...overrides,
  } as unknown as ListValue;
}

/**
 * A `ListAttributeValue`: `get(item)` → EditableValue from `values` (keyed by item id), or
 * computed by a function.
 */
export function listAttribute<T extends AttributeLike>(
  id: string,
  values: Record<string, T> | ((item: ObjectItem) => T | undefined),
  overrides: { type?: string; sortable?: boolean; filterable?: boolean; formatter?: StubFormatter<T>; universe?: T[] } = {},
): ListAttributeValue<T> {
  const lookup = typeof values === "function" ? values : (item: ObjectItem) => values[item.id];
  const sample = typeof values === "function" ? undefined : Object.values(values)[0];
  const formatter = overrides.formatter ?? defaultFormatterFor(sample);
  return {
    id,
    type: overrides.type ?? (sample instanceof Big ? "Decimal" : sample instanceof Date ? "DateTime" : typeof sample === "boolean" ? "Boolean" : "String"),
    sortable: overrides.sortable ?? true,
    filterable: overrides.filterable ?? true,
    formatter,
    universe: overrides.universe,
    isList: false,
    get: (item: ObjectItem) => editable(lookup(item) as T, { formatter, readOnly: true }),
  } as unknown as ListAttributeValue<T>;
}

/** A `ListExpressionValue` (per-item expression / text template). */
export function listExpression<T extends AttributeLike>(fn: (item: ObjectItem) => T): ListExpressionValue<T> {
  return { get: (item: ObjectItem) => dynamic(fn(item)) } as unknown as ListExpressionValue<T>;
}

/** A `ListWidgetValue` (per-item widget slot). */
export function listWidget(render: (item: ObjectItem) => ReactNode): ListWidgetValue {
  return { get: render };
}

/** A `ListActionValue` — every item gets an executable action. */
export function listAction(overrides: Parameters<typeof action>[0] = {}): ListActionValue {
  return { get: () => action(overrides) } as unknown as ListActionValue;
}

// ------------------------------------------------------------------------------- selection

export function singleSelection(selected?: ObjectItem): SelectionSingleValue {
  return { type: "Single", selection: selected, setSelection() {}, setKeepSelection() {} } as unknown as SelectionSingleValue;
}

export function multiSelection(selected: ObjectItem[] = []): SelectionMultiValue {
  return { type: "Multi", selection: selected, setSelection() {}, setKeepSelection() {} } as unknown as SelectionMultiValue;
}

// ----------------------------------------------------------------------------------- icons

/** An icon-font icon, e.g. `icon("mx-icon-lined mx-icon-add")`. */
export function icon(iconClass: string): DynamicValue<WebIcon> {
  return dynamic({ type: "icon", iconClass } as WebIcon);
}

/** A glyphicon, e.g. `glyph("glyphicon-plus")`. */
export function glyph(iconClass: string): DynamicValue<WebIcon> {
  return dynamic({ type: "glyph", iconClass } as WebIcon);
}

// ------------------------------------------------------------ core-widget-specific shapes

/**
 * TextBox props beyond its value, defaulted to what the compiled pages pass
 * (`deployment/web/pages/*.js`: all 350 TextBoxes pass `mask={""}`, and e.g.
 * Main.Customer_NewEdit.textBox1 passes `autocomplete="on"`, `submitDelay={300}`,
 * `readOnlyStyle="control"`, an empty placeholder). Note: MaskedInput passes `mask` through, so
 * the real input carries a `mask=""` attribute.
 */
export function textBoxProps(inputValue: EditableValue<any>, overrides: Record<string, unknown> = {}) {
  return {
    id: "tb1",
    inputValue,
    isPassword: false,
    placeholder: text(""),
    mask: "",
    readOnlyStyle: "control",
    autocomplete: "on",
    submitWhileEditing: false,
    submitDelay: 300,
    ...overrides,
  };
}

/** FormGroup reads `hasError.value`. */
export function formGroupProps(overrides: Record<string, unknown> = {}) {
  return {
    hasError: dynamic(false),
    orientation: "vertical",
    width: 3,
    ...overrides,
  };
}

/** DataView reads `emptyMessage.value` and `object.status`. */
export function dataViewProps(overrides: Record<string, unknown> = {}) {
  return {
    emptyMessage: text(""),
    object: { status: "available", value: objectItem("dv-1") },
    ...overrides,
  };
}
