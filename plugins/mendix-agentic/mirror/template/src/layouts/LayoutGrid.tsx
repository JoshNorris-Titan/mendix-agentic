/**
 * LayoutGrid — Studio Pro *Layout grid* (Forms$LayoutGrid) with its rows and columns. The compiler
 * turns the grid, each row and each column into a `Div` (mendix/widgets/web/Div.js:
 * `<div class={class} style={style}>`), computing the classes. Contract §2: Div is left only on
 * a few PDF pages and in the layouts — this component exists for the layouts.
 *
 *   <div class="mx-name-X mx-layoutgrid mx-layoutgrid-fluid [container-fluid] {class}">
 *     <div class="row {row class}">
 *       <div class="col-lg{-w} col-md{-tw} col{-pw} [align-self-center] {column class}">…</div>
 *
 * Model → class, verified against a compiled top-bar layout (11.12.2, model read from disk, the last
 * save): Weight 4 / TabletWeight 12 / PhoneWeight -1 → `col-lg-4 col-md-12 col`; -1/-1/-1 +
 * VerticalAlignment Center → `col-lg col-md col align-self-center`; -2/-2/-1 + Center →
 * `col-lg-auto col-md-auto col align-self-center`. So a weight of -1 is auto-fill (no number), -2
 * is auto-fit (`-auto`). The compiled pages agree (`col-lg-12 col-md-12 col-12`, `col-auto`, …).
 * Row: `row`, then VerticalAlignment Center → `align-children-center`, then SpacingBetweenColumns
 * false → `no-gutters`, then the row's own Class and design classes. All four class strings are in
 * the build ("row align-children-center no-gutters", "row no-gutters", "row primaryborderbottom",
 * "row spacing-outer-top-none …"); no compiled row combines an alignment with a Class, so the
 * order BETWEEN those two is not verified — no measured app had both.
 * Column: VerticalAlignment Center → `align-self-center`, Start → `align-self-start` (both in the
 * build); `End` occurs in the round-trip corpus only (older model states) and throws rather than
 * guess a class. Row HorizontalAlignment is `None` everywhere, so no value of it is reproduced.
 * Grid *Width*: FullWidth → `mx-layoutgrid-fluid`; FixedWidth → `mx-layoutgrid-fixed`, plus
 * `container` when the grid is not nested in another grid (measured on 11.12.0: the new-app
 * template's Home_Web page, a fixed grid at the top and two nested ones). Seen on 11.15.0: a fixed
 * grid compiled to `mx-layoutgrid-fixed` with no `container` — whether that grid was nested is not
 * known, and Ameristar (11.15.0) has no fixed grid, so on 11.15 the mirror still adds no `container`
 * until a fixed grid is measured there (FIXED_CONTAINER_RULE; SPB-135).
 *
 * `container-fluid` is COMPILED-ONLY (not the Width property). Measured on 11.12.0: the compiler
 * adds it to a FullWidth grid that is NOT nested in another grid, and never to a nested one (35 of
 * 35 outermost grids had it, 0 of 16 nested ones, whatever sat between them — a data view or a
 * container). A snippet's outermost grid compiled without it (a profile snippet, S3 golden), so
 * inside a snippet the default is none (inferred: no measured snippet had a grid to contradict
 * it). That is the default on 11.12 and on 11.15: rechecked on 11.15.0 (SPB-135, Ameristar's build:
 * 4 of 4 outermost FullWidth grids compiled with it — FeedbackModule.PopupFailure / PopupSuccess /
 * ShareFeedback, UnitTesting.ExceptionActivity_StackTrace_View; no nested grid to count). The
 * `containerFluid` prop overrides either way.
 *
 * TWO WAYS TO GIVE THE ROWS. The hand-built layouts nest `<LayoutGridRow>` / `<LayoutGridColumn>`
 * as children. A SEEDED page passes `rows` instead (M5 P3): rows and columns are not widgets in the
 * model — they have no name, so they can be no one's sidecar entry — so the translator carries them
 * as one structured prop of the grid, the way it already carries a Data grid 2's columns. Both
 * render the same DOM.
 */
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { evaluateBoolean, useExpressionEvaluator, usePage } from "../context.ts";
import { MIRROR_SETTINGS, versionAtLeast } from "../model/mendix-version.ts";
import type { DesignProperties } from "../components/designProperties.ts";
import { joinClasses, resolveNonWidgetDesign, useUniversal, type UniversalProps } from "../components/universal.ts";

/** A column weight: 1–12, -1 = auto-fill, -2 = auto-fit (the model's encoding). */
export type ColumnWeight = number;

/** One row of a seeded grid's `rows` prop (the model's `Pages$LayoutGridRow`). */
export interface LayoutGridRowSpec {
  class?: string;
  style?: CSSProperties;
  designProperties?: DesignProperties;
  /**
   * *Visibility*: `false` hides, a string is a Mendix expression source. A row and a column are
   * not widgets, so they have no widget id of their own — the GRID evaluates the expression, with
   * its own widget and object scope, and leaves the row out when it is false (hidden means absent,
   * contract §1 rule 3).
   */
  visible?: boolean | string;
  horizontalAlignment?: "None";
  verticalAlignment?: "None" | "Center" | "Start";
  spacingBetweenColumns?: boolean;
  columns?: readonly LayoutGridColumnSpec[];
}

/** One column of a row (the model's `Pages$LayoutGridColumn`). */
export interface LayoutGridColumnSpec {
  class?: string;
  style?: CSSProperties;
  designProperties?: DesignProperties;
  /** *Visibility* — evaluated by the grid, like a row's. */
  visible?: boolean | string;
  weight: ColumnWeight;
  tabletWeight: ColumnWeight;
  phoneWeight: ColumnWeight;
  /** Studio Pro's design-time preview width. Nothing is compiled from it; carried for round-trip. */
  previewWidth?: number;
  verticalAlignment?: "None" | "Center" | "Start" | "End";
  children?: ReactNode;
}

export interface LayoutGridProps extends UniversalProps {
  /** *Width*. FullWidth → `mx-layoutgrid-fluid`; FixedWidth → `mx-layoutgrid-fixed` (+ `container`, see the header). Default FullWidth. */
  width?: "FullWidth" | "FixedWidth";
  /** COMPILED-ONLY — see the header. Unset: the version's default rule. */
  containerFluid?: boolean;
  /** The rows, as a seeded page gives them. Mutually exclusive with `children`. */
  rows?: readonly LayoutGridRowSpec[];
  /** *Tab index* (model). The compiled `Div` renders none. */
  tabIndex?: number;
  children?: ReactNode;
}

/** True inside another grid: a nested grid never gets `container` / `container-fluid` (see the header). */
const NestedGrid = createContext(false);

/** `container` on an outermost FixedWidth grid: measured on 11.12.0 only (header); 11.15 adds none until measured. */
const FIXED_CONTAINER_RULE = !versionAtLeast(MIRROR_SETTINGS.mendixVersion, "11.15.0");

export function LayoutGrid(props: LayoutGridProps): ReactNode {
  const u = useUniversal(props, "LayoutGrid");
  const evaluator = useExpressionEvaluator();
  const nested = useContext(NestedGrid);
  const inSnippet = usePage().snippet === true;
  if (!u.visible) return null;
  // FixedWidth → `mx-layoutgrid-fixed` in place of `-fluid` (compiled by 11.15.0, 2026-10-22, and by 11.12.0).
  if (props.width !== undefined && props.width !== "FullWidth" && props.width !== "FixedWidth") {
    throw new Error(`LayoutGrid "${props.name}": width "${props.width as string}" is not reproduced`);
  }
  const fixed = props.width === "FixedWidth";
  const widthClass = fixed ? "mx-layoutgrid-fixed" : "mx-layoutgrid-fluid";
  // `container` (FixedWidth) / `container-fluid` (FullWidth): outermost grids only (header).
  const containerClass = fixed
    ? FIXED_CONTAINER_RULE && !nested && "container"
    : (props.containerFluid ?? (!nested && !inSnippet)) && "container-fluid";
  if (props.rows !== undefined && props.children !== undefined) {
    throw new Error(`LayoutGrid "${props.name}": give the rows as \`rows\` or as children, not both`);
  }
  // Compiled order: "mx-name-X mx-layoutgrid mx-layoutgrid-fluid [container-fluid] {class}", and for
  // FixedWidth (11.12.0) "mx-name-X mx-layoutgrid mx-layoutgrid-fixed [container] {class}".
  const [nameClass, ...rest] = u.className.split(" ");
  const shown = (visible: boolean | string | undefined): boolean =>
    visible === undefined || (typeof visible === "boolean" ? visible : evaluateBoolean(evaluator, { source: visible, kind: "visible", widget: u.widget, scope: u.scope }));
  return (
    <NestedGrid.Provider value={true}>
      <div className={joinClasses(nameClass, "mx-layoutgrid", widthClass, containerClass, rest.join(" "))} style={u.style}>
        {props.rows
          ? props.rows
              .filter((row) => shown(row.visible))
              .map((row, i) => <LayoutGridRow key={i} {...row} columns={(row.columns ?? []).filter((column) => shown(column.visible))} />)
          : props.children}
      </div>
    </NestedGrid.Provider>
  );
}

export interface LayoutGridRowProps extends LayoutGridRowSpec {
  children?: ReactNode;
}

export function LayoutGridRow(props: LayoutGridRowProps): ReactNode {
  if (props.horizontalAlignment !== undefined && props.horizontalAlignment !== "None") {
    throw new Error(`layout grid row: horizontal alignment "${props.horizontalAlignment as string}" is not reproduced (every row in the app is None)`);
  }
  // Start → `align-children-start` (compiled by 11.15.0, the new-app template's FeedbackModule.ShareFeedback, 2026-10-22).
  if (props.verticalAlignment !== undefined && props.verticalAlignment !== "None" && props.verticalAlignment !== "Center" && props.verticalAlignment !== "Start") {
    throw new Error(`layout grid row: vertical alignment "${props.verticalAlignment as string}" is not reproduced`);
  }
  const design = resolveNonWidgetDesign(props, "LayoutGridRow");
  return (
    <div
      className={joinClasses("row", props.verticalAlignment === "Center" && "align-children-center", props.verticalAlignment === "Start" && "align-children-start", props.spacingBetweenColumns === false && "no-gutters", props.class, design.classes)}
      style={design.style}
    >
      {props.columns ? props.columns.map((column, i) => <LayoutGridColumn key={i} {...column} />) : props.children}
    </div>
  );
}

export type LayoutGridColumnProps = LayoutGridColumnSpec;

function weightClass(prefix: string, weight: ColumnWeight): string {
  if (weight === -1) return prefix;
  if (weight === -2) return `${prefix}-auto`;
  if (Number.isInteger(weight) && weight >= 1 && weight <= 12) return `${prefix}-${weight}`;
  throw new Error(`layout grid column: weight ${weight} is not 1–12, -1 or -2`);
}

export function LayoutGridColumn(props: LayoutGridColumnProps): ReactNode {
  const design = resolveNonWidgetDesign(props, "LayoutGridColumn");
  if (props.verticalAlignment === "End") throw new Error('layout grid column: vertical alignment "End" is not reproduced (no compiled column in the build has it)');
  const cls = joinClasses(
    weightClass("col-lg", props.weight),
    weightClass("col-md", props.tabletWeight),
    weightClass("col", props.phoneWeight),
    props.verticalAlignment === "Center" && "align-self-center",
    props.verticalAlignment === "Start" && "align-self-start",
    props.class,
    design.classes,
  );
  return (
    <div className={cls} style={design.style}>
      {props.children}
    </div>
  );
}
