/**
 * RadioButtonGroup — Studio Pro *Radio buttons* (Pages$RadioButtonGroup), inside its FormGroup
 * (`mx-radiobuttons`, plus `inline` when *Orientation* is horizontal). Contract §3; golden:
 * FormGroup.js + RadioButtonGroup.js.
 *
 *   <div id class="mx-radiogroup" aria-labelledby="{id}-label" role="radiogroup" [aria-*]>
 *     <div class="radio"><input type="radio" id="{id}_{i}" name="{id}" value [checked] [disabled] [tabindex]>
 *                        <label for="{id}_{i}">{caption}</label></div>   ← per option
 *   </div>
 *   read-only as text: <div class="form-control-static">{value, or U+00A0}</div>
 *
 * - `aria-labelledby` is always present unless a screen-reader label is set — even with no
 *   caption, when it points at a label that does not exist (the real widget does the same).
 * - Options come from the attribute's `universe` (DataResolver). A current value outside the
 *   universe is appended as an extra option, as the real widget does.
 * - Tab index: the checked option (or the first, when nothing is checked) gets the widget's tab
 *   index — none when the model's is 0 — and every other option `tabindex="-1"`.
 * - `renderHorizontal` → `inline` on the FormGroup: all 26 compiled radio groups carry it and all
 *   radio groups in the app this was measured on are horizontal; the vertical form is not in any compiled page.
 */
import type { ReactNode } from "react";
import { EMPTY_CAPTION } from "./Text.tsx";
import { ariaLabel, FormGroup, validationAria, ValidationMessage } from "./FormGroup.tsx";
import { useInput, type InputProps } from "./input.ts";

export interface RadioButtonGroupProps extends InputProps {
  /** *Orientation* horizontal (model `renderHorizontal`). Default true. */
  renderHorizontal?: boolean;
}

export function RadioButtonGroup(props: RadioButtonGroupProps): ReactNode {
  const r = useInput(props, "mx-radiobuttons", undefined, (props.renderHorizontal ?? true) && "inline");
  if (!r.visible) return null;
  const { state, id } = r;
  let control: ReactNode;
  if (r.readOnlyStyle !== "control" && r.readOnly) {
    control = <div className="form-control-static">{state.displayValue || EMPTY_CAPTION}</div>;
  } else {
    const universe = state.universe ?? [];
    const current = state.value === undefined || state.value === null ? undefined : String(state.value);
    const options =
      current === undefined || universe.some((o) => o.value === current)
        ? universe
        : [...universe, { value: current, caption: state.displayValue }];
    control = (
      <div
        id={id}
        className="mx-radiogroup"
        {...(r.hasScreenReaderLabel ? {} : { "aria-labelledby": `${id}-label` })}
        role="radiogroup"
        {...ariaLabel(r.screenReaderLabel)}
        {...validationAria(state.validation, id)}
        aria-required={r.ariaRequired}
      >
        {options.map((option, index) => {
          const inputId = `${id}_${index}`;
          const tabbable = (current === undefined && index === 0) || current === option.value;
          return (
            <div className="radio" key={option.value}>
              <input
                type="radio"
                id={inputId}
                name={id}
                value={option.value}
                checked={current === option.value}
                onChange={() => r.setValue(option.value)}
                disabled={r.readOnly}
                tabIndex={tabbable ? r.tabIndex : -1}
              />
              <label htmlFor={inputId}>{option.caption}</label>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <FormGroup
      className={r.groupClassName}
      style={r.groupStyle}
      caption={r.label}
      labelFor={r.label !== undefined ? id : undefined}
      orientation={r.orientation}
      width={r.width}
      hasError={!!state.validation}
    >
      {control}
      <ValidationMessage id={id} validation={state.validation} />
    </FormGroup>
  );
}
