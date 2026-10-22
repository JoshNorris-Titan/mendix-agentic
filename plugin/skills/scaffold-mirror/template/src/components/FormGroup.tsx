/**
 * FormGroup — the wrapper every input widget compiles to (contract §3 "Input widgets"). Not a
 * Studio Pro widget: Studio Pro places the label, the control and the validation message as ONE
 * widget, so the input components (TextBox, TextArea, CheckBox, RadioButtonGroup, DatePicker)
 * render this themselves. Exported as a building block for other FormGroup-wrapped widgets
 * (S8's Combobox). Golden: mendix/widgets/web/FormGroup.js, composed with the real control.
 *
 * Vertical:   <div class="{class} form-group no-columns [has-error]">
 *               <label class="control-label" for="{id}" id="{id}-label">{caption}</label>   ← only with a caption
 *               {control}
 *             </div>
 * Horizontal: <div class="{class} form-group [has-error]">
 *               <label class="control-label col-sm-{N}" …>{caption}</label>
 *               <div class="col-sm-{12-N} [col-sm-offset-{N} when no caption]">{control}</div>
 *             </div>
 *
 * The caption renders as given — NOT through InlineText — so an empty caption is `:empty`.
 */
import type { CSSProperties, ReactNode } from "react";
import { joinClasses } from "./universal.ts";

export type Orientation = "vertical" | "horizontal";

export interface FormGroupProps {
  /** The full class list the compiler gives the group: `mx-name-X {class} {type class} …`. */
  className: string;
  style?: CSSProperties;
  /** The label caption; undefined = no label. */
  caption?: string;
  /** The control's element id; the label points at it. Only used with a caption. */
  labelFor?: string;
  orientation: Orientation;
  /** Label width N (horizontal only). */
  width: number;
  hasError: boolean;
  children?: ReactNode;
}

export function FormGroup(props: FormGroupProps): ReactNode {
  const horizontal = props.orientation === "horizontal";
  const hasCaption = props.caption !== undefined;
  return (
    <div
      className={joinClasses(props.className, "form-group", props.hasError && "has-error", !horizontal && "no-columns")}
      style={props.style}
    >
      {hasCaption ? (
        <label
          className={joinClasses("control-label", horizontal && `col-sm-${props.width}`)}
          htmlFor={props.labelFor}
          id={props.labelFor ? `${props.labelFor}-label` : undefined}
        >
          {props.caption}
        </label>
      ) : null}
      {horizontal ? (
        <div className={joinClasses(`col-sm-${12 - props.width}`, !hasCaption && `col-sm-offset-${props.width}`)}>
          {props.children}
        </div>
      ) : (
        props.children
      )}
    </div>
  );
}

/** The validation message every input renders after its control (the client's Alert). */
export function ValidationMessage({ id, validation }: { id: string; validation: string | undefined }): ReactNode {
  return validation ? (
    <div id={`${id}-error`} className="alert alert-danger mx-validation-message" role="alert">
      {validation}
    </div>
  ) : null;
}

/** `aria-invalid` + `aria-describedby` when invalid (the client's getValidationAriaProps). */
export function validationAria(validation: string | undefined, id: string): Record<string, string | boolean> {
  return validation ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};
}

/** `aria-label` when non-empty (the client's getAriaLabelProps). */
export function ariaLabel(value: string | undefined): Record<string, string> {
  return value ? { "aria-label": value } : {};
}
