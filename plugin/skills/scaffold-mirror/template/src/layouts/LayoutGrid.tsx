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
 * Model → class, verified against the compiled Titan_TopBar_Layout (model read from disk, the last
 * save): Weight 4 / TabletWeight 12 / PhoneWeight -1 → `col-lg-4 col-md-12 col`; -1/-1/-1 +
 * VerticalAlignment Center → `col-lg col-md col align-self-center`; -2/-2/-1 + Center →
 * `col-lg-auto col-md-auto col align-self-center`. So a weight of -1 is auto-fill (no number), -2
 * is auto-fit (`-auto`). The compiled pages agree (`col-lg-12 col-md-12 col-12`, `col-auto`, …).
 * Row: `row`, then VerticalAlignment Center → `align-children-center`, then SpacingBetweenColumns
 * false → `no-gutters`, then the row's own Class and design classes. All four class strings are in
 * the build ("row align-children-center no-gutters", "row no-gutters", "row primaryborderbottom",
 * "row spacing-outer-top-none …"); no compiled row combines an alignment with a Class, so the
 * order BETWEEN those two is not verified — nothing in this app has both.
 * Column: VerticalAlignment Center → `align-self-center`, Start → `align-self-start` (both in the
 * build); `End` occurs in the round-trip corpus only (older model states) and throws rather than
 * guess a class. Row HorizontalAlignment is `None` everywhere, so no value of it is reproduced.
 * Grid *Width*: FullWidth → `mx-layoutgrid-fluid`. Every one of the build's 310 compiled grids is
 * fluid, so `FixedWidth` — in the corpus only — throws.
 *
 * `containerFluid` is COMPILED-ONLY: whether the compiler adds `container-fluid` to the grid. It is
 * not the Width property — all three grids in the TopBar layout and Snip_MyProfile are FullWidth,
 * and only the layout's own has it (89 compiled grids have it, 150 do not). Rule not determined.
 *
 * TWO WAYS TO GIVE THE ROWS. The hand-built layouts nest `<LayoutGridRow>` / `<LayoutGridColumn>`
 * as children. A SEEDED page passes `rows` instead (M5 P3): rows and columns are not widgets in the
 * model — they have no name, so they can be no one's sidecar entry — so the translator carries them
 * as one structured prop of the grid, the way it already carries a Data grid 2's columns. Both
 * render the same DOM.
 */
import type { CSSProperties, ReactNode } from "react";
import { evaluateBoolean, useExpressionEvaluator } from "../context.ts";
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
  /** *Width*. Every compiled grid in the build is FullWidth (→ `mx-layoutgrid-fluid`). */
  width?: "FullWidth" | "FixedWidth";
  /** COMPILED-ONLY — see the header. */
  containerFluid?: boolean;
  /** The rows, as a seeded page gives them. Mutually exclusive with `children`. */
  rows?: readonly LayoutGridRowSpec[];
  /** *Tab index* (model). The compiled `Div` renders none. */
  tabIndex?: number;
  children?: ReactNode;
}

export function LayoutGrid(props: LayoutGridProps): ReactNode {
  const u = useUniversal(props, "LayoutGrid");
  const evaluator = useExpressionEvaluator();
  if (!u.visible) return null;
  // FixedWidth → `mx-layoutgrid-fixed` in place of `-fluid` (starter: compiled by Studio Pro 11.15.0,
  // POC MyFirstModule.Home_Web layoutGrid2, 2026-10-22). Titan Time had no fixed grid and threw.
  if (props.width !== undefined && props.width !== "FullWidth" && props.width !== "FixedWidth") {
    throw new Error(`LayoutGrid "${props.name}": width "${props.width as string}" is not reproduced`);
  }
  const widthClass = props.width === "FixedWidth" ? "mx-layoutgrid-fixed" : "mx-layoutgrid-fluid";
  if (props.rows !== undefined && props.children !== undefined) {
    throw new Error(`LayoutGrid "${props.name}": give the rows as \`rows\` or as children, not both`);
  }
  // Compiled order: "mx-name-X mx-layoutgrid mx-layoutgrid-fluid [container-fluid] {class}".
  const [nameClass, ...rest] = u.className.split(" ");
  const shown = (visible: boolean | string | undefined): boolean =>
    visible === undefined || (typeof visible === "boolean" ? visible : evaluateBoolean(evaluator, { source: visible, kind: "visible", widget: u.widget, scope: u.scope }));
  return (
    <div className={joinClasses(nameClass, "mx-layoutgrid", widthClass, props.containerFluid && "container-fluid", rest.join(" "))} style={u.style}>
      {props.rows
        ? props.rows
            .filter((row) => shown(row.visible))
            .map((row, i) => <LayoutGridRow key={i} {...row} columns={(row.columns ?? []).filter((column) => shown(column.visible))} />)
        : props.children}
    </div>
  );
}

export interface LayoutGridRowProps extends LayoutGridRowSpec {
  children?: ReactNode;
}

export function LayoutGridRow(props: LayoutGridRowProps): ReactNode {
  if (props.horizontalAlignment !== undefined && props.horizontalAlignment !== "None") {
    throw new Error(`layout grid row: horizontal alignment "${props.horizontalAlignment as string}" is not reproduced (every row in the app is None)`);
  }
  // Start → `align-children-start` (starter: compiled by Studio Pro 11.15.0, POC FeedbackModule.ShareFeedback, 2026-10-22).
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
