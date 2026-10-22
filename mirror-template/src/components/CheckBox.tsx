/**
 * CheckBox — Studio Pro *Check box* (Pages$CheckBox), inside its FormGroup (`mx-checkbox`).
 * Contract §3; golden: FormGroup.js + CheckBox.js.
 *
 *   <input type="checkbox" id [checked] [disabled] [tabindex] [aria-*]>
 *   <label class="control-label" for="{id}">{caption}</label>     ← label position "AfterControl" only
 *   read-only as text: <div class="form-control-static">{value}</div>   (no U+00A0 fallback)
 *
 * *Label position* decides where the caption goes (compiled pages, 53 check boxes):
 * - "Default": the caption is the FormGroup's label (`for` = the input).
 * - "AfterControl": the FormGroup gets no label and the class `label-after`; the check box
 *   renders its own label after the input.
 * - "BeforeControl": its compiled form is not in any compiled page — throws.
 */
import type { ReactNode } from "react";
import { ariaLabel, FormGroup, validationAria, ValidationMessage } from "./FormGroup.tsx";
import { useInput, type InputProps } from "./input.ts";

/** Studio Pro *Label position* (LabelPosition). */
export type LabelPosition = "Default" | "BeforeControl" | "AfterControl";

export interface CheckBoxProps extends InputProps {
  /** *Label position*. Default "Default". */
  labelPosition?: LabelPosition;
}

export function CheckBox(props: CheckBoxProps): ReactNode {
  const position = props.labelPosition ?? "Default";
  if (position === "BeforeControl") {
    throw new Error(`CheckBox "${props.name}": labelPosition "BeforeControl" — its compiled form is not verified`);
  }
  const after = position === "AfterControl";
  const r = useInput(props, "mx-checkbox", undefined, after && "label-after");
  if (!r.visible) return null;
  const { state, id } = r;
  const control =
    r.readOnly && r.readOnlyStyle === "text" ? (
      <div className="form-control-static">{state.value === undefined ? "" : state.displayValue}</div>
    ) : (
      <input
        type="checkbox"
        id={id}
        tabIndex={r.tabIndex}
        onChange={(e) => r.setValue(e.target.checked)}
        checked={state.value === true}
        disabled={r.readOnly}
        {...ariaLabel(r.screenReaderLabel)}
        {...validationAria(state.validation, id)}
      />
    );
  return (
    <FormGroup
      className={r.groupClassName}
      style={r.groupStyle}
      caption={after ? undefined : r.label}
      labelFor={!after && r.label !== undefined ? id : undefined}
      orientation={r.orientation}
      width={r.width}
      hasError={!!state.validation}
    >
      {control}
      {after && r.label !== undefined ? (
        <label className="control-label" htmlFor={id}>
          {r.label}
        </label>
      ) : null}
      <ValidationMessage id={id} validation={state.validation} />
    </FormGroup>
  );
}
