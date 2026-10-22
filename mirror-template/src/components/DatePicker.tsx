/**
 * DatePicker — Studio Pro *Date picker* (Pages$DatePicker), inside its FormGroup
 * (`mx-datepicker`). Contract §3; golden: FormGroup.js + DatePicker.js.
 *
 *   <div class="mx-compound-control">
 *     <input class="form-control" type="text" value placeholder id [disabled] [tabindex] [aria-*]>
 *     <button type="button" class="btn mx-button" aria-label="{system text}" tabindex="-1" [disabled]>
 *       <span class="mx-icon-filled mx-icon-calendar"></span>
 *     </button>                                                   ← not in time-only mode
 *   </div>
 *   read-only as text: <div class="form-control-static">{value, or U+00A0}</div>
 *
 * - `placeholder` is ALWAYS rendered: the model's placeholder when non-empty, else the date
 *   formatter's own placeholder (`AttributeState.formatPlaceholder`, e.g. "mm/dd/yyyy"), else "".
 * - The button's `aria-label` is the system text `mxui.widget.DatePicker.open_datepicker`, which
 *   the compiler bakes into the page ("Show date picker").
 * - The calendar popup (`div.mx-calendar`, portalled to `body`) exists only while open; the mirror
 *   renders the closed state only. The mobile native `<input type="date">` is not rendered.
 * - A date is typed (M5 P1, ./input.ts → `edit`): parsed by the date format's pattern on blur,
 *   "Invalid date" when it does not match; the calendar button opens nothing.
 * - Mode (date / datetime / time) derives from *Formatting → Date format*: Date → date,
 *   DateTime → datetime, Time → time (no calendar button); Custom → by the pattern's tokens.
 */
import type { ReactNode } from "react";
import type { FormattingInfo } from "../context.ts";
import type { Caption } from "./caption.ts";
import { EMPTY_CAPTION } from "./Text.tsx";
import { ariaLabel, FormGroup, validationAria, ValidationMessage } from "./FormGroup.tsx";
import { useInput, type InputProps } from "./input.ts";
import { systemText } from "./systemTexts.ts";

export interface DatePickerProps extends InputProps {
  /** *Placeholder* (model `ct:placeholderTemplate`). */
  placeholder?: Caption;
  /** *Formatting* — the date format decides the mode; the DataResolver formats the value. */
  formattingInfo?: FormattingInfo;
}

export type DatePickerMode = "date" | "datetime" | "time";

/** The mode the compiler derives from the date format. */
export function datePickerMode(formatting: FormattingInfo | undefined): DatePickerMode {
  switch (formatting?.dateFormat ?? "Date") {
    case "Date":
      return "date";
    case "DateTime":
      return "datetime";
    case "Time":
      return "time";
    case "Custom": {
      // Unquoted pattern letters only.
      const letters = (formatting?.customDateFormat ?? "").replace(/'[^']*'?/g, "");
      const hasDate = /[yMdEGLQwWDu]/.test(letters);
      const hasTime = /[HhKkmsSaA]/.test(letters);
      return hasDate && hasTime ? "datetime" : hasTime ? "time" : "date";
    }
  }
}

export function DatePicker(props: DatePickerProps): ReactNode {
  const r = useInput(props, "mx-datepicker", props.formattingInfo);
  if (!r.visible) return null;
  const { state, id } = r;
  const mode = datePickerMode(props.formattingInfo);
  const control =
    r.readOnlyStyle !== "control" && r.readOnly ? (
      <div className="form-control-static">{state.displayValue || EMPTY_CAPTION}</div>
    ) : (
      <div className="mx-compound-control">
        <input
          className="form-control"
          type="text"
          value={r.edit.text}
          onChange={r.edit.onChange}
          onFocus={r.edit.onFocus}
          onBlur={r.edit.onBlur}
          placeholder={r.caption(props.placeholder) || (state.formatPlaceholder ?? "")}
          id={id}
          tabIndex={r.tabIndex}
          disabled={r.readOnly}
          {...ariaLabel(r.screenReaderLabel)}
          {...validationAria(state.validation, id)}
          aria-required={r.ariaRequired}
        />
        {mode !== "time" ? (
          <button
            type="button"
            className="btn mx-button"
            aria-label={systemText("mxui.widget.DatePicker.open_datepicker")}
            tabIndex={-1}
            disabled={r.readOnly}
          >
            <span className="mx-icon-filled mx-icon-calendar" />
          </button>
        ) : null}
      </div>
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
