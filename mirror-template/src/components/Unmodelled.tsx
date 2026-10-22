/**
 * Unmodelled — a model widget the library has no component for yet (Pages$LayoutGrid, the
 * Datagrid / Gallery / Combobox pluggable widgets until S8, a snippet call, a layout the mirror
 * does not reproduce, …). Added by S6: the translator seeds such a widget to
 *
 *   <Unmodelled type="Pages$LayoutGrid" name="layoutGrid1">{its child widgets}</Unmodelled>
 *
 * and keeps its whole model JSON in the page's `.raw.json` sidecar, so it still round-trips.
 * `type` is the model `$Type` — for a pluggable widget its widget id
 * (`com.mendix.widget.web.gallery.Gallery`), for a layout `Layout` (then `name` is the layout).
 *
 * WHAT IT RENDERS — mirror chrome, never the widget's DOM, and never silently:
 *
 *   <div class="mirror-unresolved" data-mirror-unmodelled="{type}" data-mirror-widget="{name}" style="…">
 *     <div data-mirror-unmodelled-label="">unmodelled: {type} · {name}</div>
 *     {children}                                   ← the widgets the model nests inside it, in order
 *   </div>
 *
 * The class is S4's unresolved-marker class (src/data/unresolved.ts → UNRESOLVED_CLASS), so
 * `findUnresolved(document)` and `shot` (UNRESOLVED_SELECTOR) report the page as failing while it
 * contains one. It carries no `mx-name-*` class: no app stylesheet rule may match mirror chrome.
 * The inline style is chrome too (the only styling the mirror adds, like the unresolved banner).
 */
import type { CSSProperties, ReactNode } from "react";
import { UNRESOLVED_CLASS } from "../data/unresolved.ts";

/** The marker's label text prefix. */
export const UNMODELLED_TEXT = "unmodelled:";
/** Attribute on the marker element (value: the model type). */
export const UNMODELLED_ATTR = "data-mirror-unmodelled";
/** Everything a selector can use to find Unmodelled markers. */
export const UNMODELLED_SELECTOR = `[${UNMODELLED_ATTR}]`;

export interface UnmodelledProps {
  /** The model `$Type` (a pluggable widget's id; `Layout` for a layout). */
  type: string;
  /** The widget's name (a layout's qualified name). */
  name: string;
  /** The widgets the model nests inside it. */
  children?: ReactNode;
}

const BOX: CSSProperties = {
  border: "2px dashed #d97706",
  background: "#fff8e6",
  padding: "4px",
  margin: "2px 0",
};

const LABEL: CSSProperties = {
  font: "11px/1.4 ui-monospace, Consolas, monospace",
  color: "#7c2d12",
};

export function Unmodelled(props: UnmodelledProps): ReactNode {
  return (
    <div className={UNRESOLVED_CLASS} {...{ [UNMODELLED_ATTR]: props.type, "data-mirror-widget": props.name }} style={BOX}>
      <div data-mirror-unmodelled-label="" style={LABEL}>
        {UNMODELLED_TEXT} {props.type} · {props.name}
      </div>
      {props.children}
    </div>
  );
}
