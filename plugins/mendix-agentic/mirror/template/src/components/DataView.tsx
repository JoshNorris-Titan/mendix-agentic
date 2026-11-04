/**
 * DataView — Studio Pro *Data view* (Pages$DataView). Contract §3:
 *
 *   <div class="mx-dataview mx-name-X {form-horizontal|form-vertical} {class}">
 *     <div class="mx-dataview-content">…body…</div>
 *     <div class="mx-dataview-message"><div><p>{no-entity message}</p></div></div>  ← no object, non-empty message
 *     <div class="mx-dataview-controls" [style="display: none"]>…footer…</div>     ← only with footer widgets
 *   </div>
 *
 * The compiler never passes the DataView a tab index, so `data-focusindex` never appears (the
 * real widget emits it only when given one — S0 finding).
 *
 * Form settings are inherited by the inputs inside, through FormContext (./form.ts):
 * `labelWidth` (0 = vertical, N = horizontal with label width N — there is no separate
 * orientation property), `readOnlyStyle`, and `editability`.
 *
 * Data: with a `dataSource`, the object comes from the DataResolver (S4) and is given to the
 * body as its object scope; `null` means no object, which shows the no-entity message. Without a
 * `dataSource` the DataView adds no scope of its own (children see the enclosing one).
 *
 * Not reproduced: `useLegacyResize` — the real DataView writes inline `height`/`overflow` on
 * `.mx-dataview-content` inside a fixed-height parent (a popup). JavaScript layout, not CSS.
 * Golden: mendix/widgets/web/DataView.js.
 */
import { Children, type ReactNode } from "react";
import { evaluateBoolean, ObjectContext, useDataResolver, useExpressionEvaluator, type ModelJson } from "../context.ts";
import { FormContext, useForm, type DataViewReadOnlyStyle, type FormSettings } from "./form.ts";
import { joinClasses, useUniversal, type UniversalProps } from "./universal.ts";

/** Studio Pro *Editable* / *Editability* values (EditableEnum). */
export type Editability = "Always" | "Never" | "Conditional";

export interface DataViewProps extends UniversalProps {
  /** *Label width* (weight). 0 = vertical form; N (1–11) = horizontal, label `col-sm-N`. */
  labelWidth: number;
  /** *Read-only style* the inputs inherit. Default "Control". */
  readOnlyStyle?: DataViewReadOnlyStyle;
  /** *Editability*. Default "Always". */
  editability?: Editability;
  /** The expression source of `conditionalEditabilitySettings`, used when editability is "Conditional". */
  editabilityCondition?: string;
  /** *Show footer*. Default true. With footer widgets and showFooter false, the footer is rendered hidden. */
  showFooter?: boolean;
  /** *No entity message* (model `t:noEntityMessage`): a plain translatable text, never a template. */
  noEntityMessage?: string;
  /** The model's `dataSource` JSON; resolved by the DataResolver. */
  dataSource?: ModelJson;
  /** Footer widgets (model `footerWidgets`). */
  footer?: ReactNode;
  /** Body widgets (model `widgets`). */
  children?: ReactNode;
}

export function DataView(props: DataViewProps): ReactNode {
  const u = useUniversal(props, "DataView");
  const resolver = useDataResolver();
  const evaluator = useExpressionEvaluator();
  const parentForm = useForm();
  if (!u.visible) return null;

  const hasSource = props.dataSource !== undefined;
  const object = hasSource ? resolver.object({ dataSource: props.dataSource!, widget: u.widget, scope: u.scope }) : u.scope;

  const editability = props.editability ?? "Always";
  let editable = editability === "Always";
  if (editability === "Conditional") {
    if (props.editabilityCondition === undefined) {
      throw new Error(`DataView "${props.name}": editability "Conditional" needs editabilityCondition`);
    }
    editable = evaluateBoolean(evaluator, { source: props.editabilityCondition, kind: "editable", widget: u.widget, scope: object });
  }
  const form: FormSettings = {
    labelWidth: props.labelWidth,
    readOnlyStyle: props.readOnlyStyle ?? "Control",
    editable: editable && parentForm.editable,
  };

  // A data view with label width 0 nested in a horizontal one compiles `form-horizontal` (one case
  // measured on 11.12.2, no counter-example; not yet rechecked on 11.15); a top-level one with 0 is
  // `form-vertical`. Inputs inside still take this view's own label width.
  const horizontal = props.labelWidth > 0 || parentForm.labelWidth > 0;
  const message = props.noEntityMessage ?? "";
  const hasFooter = Children.count(props.footer) > 0;
  const showFooter = props.showFooter ?? true;

  return (
    <div
      className={joinClasses("mx-dataview", u.className, horizontal ? "form-horizontal" : "form-vertical")}
      style={u.style}
    >
      <div className="mx-dataview-content">
        <FormContext.Provider value={form}>
          <ObjectContext.Provider value={object}>{props.children}</ObjectContext.Provider>
        </FormContext.Provider>
      </div>
      {message.length > 0 && hasSource && object === null ? (
        <div className="mx-dataview-message">
          <div>
            <p>{message}</p>
          </div>
        </div>
      ) : null}
      {hasFooter ? (
        <div className="mx-dataview-controls" style={showFooter ? undefined : { display: "none" }}>
          <FormContext.Provider value={form}>
            <ObjectContext.Provider value={object}>{props.footer}</ObjectContext.Provider>
          </FormContext.Provider>
        </div>
      ) : null}
    </div>
  );
}
