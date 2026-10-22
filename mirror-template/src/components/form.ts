/**
 * The form settings a DataView gives the input widgets inside it — exactly what the compiler
 * copies from `Pages$DataView` onto each FormGroup / input (verified live at pre-build, see
 * fixtures/SOURCE.md):
 *
 * - `labelWidth` IS the orientation: 0 → `orientation="vertical"` (DataView `form-vertical`);
 *   N > 0 → `orientation="horizontal"` + `width={N}` (DataView `form-horizontal`).
 * - `readOnlyStyle` ("Control" | "Text") is what an input's `readOnlyStyle: "Inherit"` resolves to.
 * - `editable` is the DataView's editability, resolved; false makes every input inside read-only.
 *
 * Outside any DataView the defaults apply: vertical, read-only style Control, editable.
 * A ListView item passes its enclosing form settings through unchanged (not verified against a
 * compiled page with a horizontal DataView around a ListView; none exists in the app).
 */
import { createContext, useContext } from "react";

export type DataViewReadOnlyStyle = "Control" | "Text";

export interface FormSettings {
  labelWidth: number;
  readOnlyStyle: DataViewReadOnlyStyle;
  editable: boolean;
}

export const DEFAULT_FORM: FormSettings = { labelWidth: 0, readOnlyStyle: "Control", editable: true };

export const FormContext = createContext<FormSettings>(DEFAULT_FORM);

export function useForm(): FormSettings {
  return useContext(FormContext);
}
