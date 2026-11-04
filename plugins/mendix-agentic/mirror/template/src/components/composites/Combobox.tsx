/**
 * Combobox — the *Combo box* pluggable widget (com.mendix.widget.web.combobox.Combobox 2.7.1),
 * composed as the compiled pages compose it (deployment/web/pages/Shop.Order_NewEdit.js,
 * cbCustomer / cbWarehouse / cbSalesRep):
 *
 *   <FormGroup class="mx-name-X {class} {design classes} {dynamic}" caption={label} labelFor={id} orientation …>
 *     <Combobox name="X" id={id} … />          ← the REAL widget: .widget-combobox › -input-container, -menu …
 *   </FormGroup>
 *
 * The widget's *Label*, *Visibility* and *Editability* are Studio Pro system properties, so they
 * sit OUTSIDE the widget as they do on an input: the label is the FormGroup's caption (S2's
 * FormGroup — the compiler adds no type class for a Combobox, contract §3), the orientation and
 * label width come from the enclosing DataView, visibility removes the whole group, and
 * editability makes the value read-only — the compiler folds it into the association's
 * `isEditable`, i.e. the ReferenceValue's `readOnly` (cbSalesRep). The Combobox itself gets no
 * class and no style; it gets `name` and the element `id` the label points at.
 *
 * Props: universal ones; `label` (model `ct:labelTemplate`; undefined = no label), `editable`,
 * `editabilityCondition` (as on an input, src/components/input.ts); and one per property of the
 * model's `object` (./model-props.ts): `source`, `optionsSourceType`, `attributeAssociation` (the
 * association path JSON), `optionsSourceAssociationDataSource` / `optionsSourceDatabaseDataSource`
 * (data-source JSON), the caption attributes (qualified names), `customEditability` +
 * `customEditabilityExpression`, `readOnlyStyle`, the actions and the caption texts.
 * Validation messages: only an association's, read off the object in scope (one-step path), and shown
 * by the real widget itself, under the control; the GROUP still never gets `has-error` (the client's
 * FormGroup sets it, the widget cannot).
 */
import RealCombobox from "@checkout/deployment/web/widgets/com/mendix/widget/web/combobox/Combobox.mjs";
import type { ReactNode } from "react";
import { evaluateBoolean, useExpressionEvaluator } from "../../context.ts";
import { useCaptionResolver, type Caption } from "../caption.ts";
import type { Editability } from "../DataView.tsx";
import { useForm } from "../form.ts";
import { FormGroup } from "../FormGroup.tsx";
import { useElementId, useUniversal, type UniversalProps } from "../universal.ts";
import { modelPropNames, usePluggableProps } from "./adapter.ts";
import type { ComboboxModelProps } from "./model-props.ts";

export const COMBOBOX_WIDGET_ID = "com.mendix.widget.web.combobox.Combobox";
const NAMES = modelPropNames(COMBOBOX_WIDGET_ID);

export interface ComboboxProps extends UniversalProps, ComboboxModelProps {
  /** The label caption (model `ct:labelTemplate`). Undefined = no label. */
  label?: Caption;
  /** *Editable*. Default "Always". */
  editable?: Editability;
  /** The expression source of `conditionalEditabilitySettings`, used when editable is "Conditional". */
  editabilityCondition?: string;
  /** *Tab index*. */
  tabIndex?: number;
}

export function Combobox(props: ComboboxProps): ReactNode {
  const u = useUniversal(props, COMBOBOX_WIDGET_ID);
  const id = useElementId(u.widget);
  const form = useForm();
  const evaluator = useExpressionEvaluator();
  const caption = useCaptionResolver();
  let editable = true;
  if (u.visible) {
    const setting = props.editable ?? "Always";
    if (setting === "Never") editable = false;
    else if (setting === "Conditional") {
      if (props.editabilityCondition === undefined) throw new Error(`Combobox "${props.name}": editable "Conditional" needs editabilityCondition`);
      editable = evaluateBoolean(evaluator, { source: props.editabilityCondition, kind: "editable", widget: u.widget, scope: u.scope });
    }
  }
  const real = usePluggableProps(COMBOBOX_WIDGET_ID, props, u, NAMES, { readOnly: !form.editable || !editable });
  if (!real) return null;
  const { class: _class, style: _style, ...widgetProps } = real;
  return (
    <FormGroup
      className={u.className}
      style={u.style}
      caption={caption(props.label, u.widget, u.scope)}
      labelFor={id}
      orientation={form.labelWidth > 0 ? "horizontal" : "vertical"}
      width={form.labelWidth}
      hasError={false}
    >
      <RealCombobox {...widgetProps} id={id} />
    </FormGroup>
  );
}
