/**
 * TextBox — Studio Pro *Text box* (Pages$TextBox), inside its FormGroup (`mx-textbox`).
 * Contract §3; golden: FormGroup.js + TextBox.js composed as the compiled pages compose them.
 *
 *   <input id class="form-control" type="text|password" value [maxlength] [placeholder]
 *          mask="" autocomplete="on|off" [disabled] [tabindex] [aria-*]>
 *   read-only as text: <div class="form-control-static">{value, or U+00A0}</div>
 *   then the validation message when invalid.
 *
 * `mask=""` is real: every compiled TextBox passes `mask={""}` and MaskedInput passes it through
 * to the element (S0 finding). Behaviour props (submit behaviour, keyboard type, actions,
 * autofocus, input mask) are not rendered; carry them in `raw`. Typing edits the attribute (M5 P1,
 * ./input.ts → `edit`), and the on-change action in `raw` runs when the value changed.
 */
import type { ReactNode } from "react";
import type { FormattingInfo } from "../context.ts";
import type { Caption } from "./caption.ts";
import { EMPTY_CAPTION } from "./Text.tsx";
import { ariaLabel, FormGroup, validationAria, ValidationMessage } from "./FormGroup.tsx";
import { effectiveMaxLength, useInput, type InputProps } from "./input.ts";

/** Studio Pro *Autocomplete purpose* values the mirror can render (verified: On; Off). */
export type AutocompletePurpose = "On" | "Off";

export interface TextBoxProps extends InputProps {
  /** *Password* (model `isPasswordBox`). */
  isPasswordBox?: boolean;
  /** *Placeholder* (model `ct:placeholderTemplate`); rendered only when non-empty. */
  placeholder?: Caption;
  /** *Maximum length*: -1 (default) = the attribute's length, N > 0 = N. */
  maxLengthCode?: number;
  /** *Autocomplete*. Default true. */
  autocomplete?: boolean;
  /** *Autocomplete purpose*. Default "On". */
  autocompletePurpose?: AutocompletePurpose;
  /** *Formatting* — passed to the DataResolver, which formats the display value. */
  formattingInfo?: FormattingInfo;
}

function autocompleteAttr(props: TextBoxProps): string {
  if (props.autocomplete === false) return "off";
  const purpose = props.autocompletePurpose ?? "On";
  if (purpose === "On") return "on";
  if (purpose === "Off") return "off";
  throw new Error(`TextBox "${props.name}": autocompletePurpose "${purpose as string}" — its compiled value is not verified`);
}

export function TextBox(props: TextBoxProps): ReactNode {
  const r = useInput(props, "mx-textbox", props.formattingInfo);
  if (!r.visible) return null;
  const { state, id } = r;
  const control =
    r.readOnly && r.readOnlyStyle !== "control" ? (
      <div className="form-control-static">{(props.isPasswordBox ? "" : state.displayValue) || EMPTY_CAPTION}</div>
    ) : (
      <input
        id={id}
        className="form-control"
        type={props.isPasswordBox ? "password" : "text"}
        value={r.edit.text}
        onChange={r.edit.onChange}
        onFocus={r.edit.onFocus}
        onBlur={r.edit.onBlur}
        tabIndex={r.tabIndex}
        maxLength={effectiveMaxLength(props.maxLengthCode, state)}
        placeholder={r.caption(props.placeholder) || undefined}
        disabled={r.readOnly}
        {...{ mask: "" }}
        autoComplete={autocompleteAttr(props)}
        {...ariaLabel(r.screenReaderLabel)}
        {...validationAria(state.validation, id)}
        aria-required={r.ariaRequired}
      />
    );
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
