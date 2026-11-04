/**
 * What every input widget shares: the model properties of Pages$MemberWidget / AttributeWidget,
 * and one hook that turns them — plus the enclosing DataView's form settings and the attribute's
 * state from the DataResolver — into exactly the values the compiler and the client give the real
 * FormGroup + control.
 *
 * Read-only: the control is read-only when the DataView is not editable, the input's own
 * *Editable* is "Never" (or "Conditional" evaluating false), or the resolver says the attribute
 * is read-only. *Read-only style* "Inherit" takes the DataView's; the client then renders a
 * read-only control as text (`form-control-static`) when that style is Text, else disabled.
 *
 * EDITING (M5 P1 — it was a literal no-op): the hook also gives the control what it needs to edit
 * the attribute through DataResolver.setAttribute, which writes the D6 session so the page
 * re-renders from it:
 *   `edit` (text controls: TextBox, TextArea, DatePicker)
 *     while focused the control shows the text as typed (the draft); every keystroke whose text
 *     parses is written at once, so the store — and every widget reading the attribute — follows
 *     the typing (a String always parses); text that does not parse yet ("1.", "abc") is kept in the
 *     draft and not written. On blur the draft is written for good — text that does not parse then
 *     becomes the attribute's validation message ("Invalid number") — and the control shows the
 *     store's formatted value again.
 *   `setValue` (CheckBox, RadioButtonGroup) writes a typed value at once.
 * The input's *On change* action (model `onChangeAction`, compiled property `onChangeEvent`) runs
 * through DataResolver.execute when the value changed: on blur for text, on the click for a check
 * box or radio button — as the client runs it for *Submit behaviour* "On end editing".
 */
import Big from "big.js";
import { useRef, useState } from "react";
import {
  evaluateBoolean,
  useDataResolver,
  useExpressionEvaluator,
  type AttributeRequest,
  type AttributeState,
  type FormattingInfo,
  type ModelJson,
  type WidgetRef,
} from "../context.ts";
import { useCaptionResolver, type Caption } from "./caption.ts";
import type { Editability } from "./DataView.tsx";
import { useForm } from "./form.ts";
import type { Orientation } from "./FormGroup.tsx";
import { joinClasses, useElementId, useUniversal, type UniversalProps } from "./universal.ts";

/** Studio Pro *Read-only style* on an input (ReadOnlyStyle). */
export type ReadOnlyStyle = "Inherit" | "Control" | "Text";

export interface InputProps extends UniversalProps {
  /** The attribute (model `attributeRef.attribute`), e.g. "Main.Customer.CompanyName". */
  attribute: string;
  /** The label caption (model `ct:labelTemplate`). Undefined = the widget has no label. */
  label?: Caption;
  /** *Editable*. Default "Always". */
  editable?: Editability;
  /** The expression source of `conditionalEditabilitySettings`, used when editable is "Conditional". */
  editabilityCondition?: string;
  /** *Read-only style*. Default "Inherit" (the DataView's). */
  readOnlyStyle?: ReadOnlyStyle;
  /** *Aria required*. */
  ariaRequired?: boolean;
  /** *Screen reader label* (model `ct:screenReaderLabel`) → `aria-label` when non-empty. */
  screenReaderLabel?: Caption;
  /** *Tab index*. The compiler passes it only when non-zero. */
  tabIndex?: number;
}

export interface ResolvedInput {
  visible: boolean;
  widget: WidgetRef;
  /** The control's DOM id (also the label's `for`). */
  id: string;
  /** FormGroup class list: `mx-name-X {class} {dynamic} {type class} {extra}`. */
  groupClassName: string;
  groupStyle: UniversalProps["style"];
  orientation: Orientation;
  width: number;
  state: AttributeState;
  readOnly: boolean;
  /** Resolved read-only style, as the compiler passes it to the control. */
  readOnlyStyle: "control" | "text";
  /** The control's tabIndex prop (undefined when the model's is 0). */
  tabIndex: number | undefined;
  ariaRequired: true | undefined;
  /** True when the model has a (non-empty) screen-reader label — the compiler then passes `ariaLabel`. */
  hasScreenReaderLabel: boolean;
  /** The resolved label; undefined = no label. */
  label: string | undefined;
  screenReaderLabel: string | undefined;
  /** Resolves another caption of this widget (e.g. its placeholder). */
  caption: (caption: Caption | undefined) => string | undefined;
  /** A text control's value and handlers (see the header). */
  edit: TextEditing;
  /** Writes a typed value at once and runs the on-change action (a check box's boolean, a radio button's value). */
  setValue(value: unknown): void;
}

/** What a text control renders and calls (see the header). */
export interface TextEditing {
  /** The text the control shows: the draft while typing, else the attribute's display value. */
  text: string;
  onChange(event: { target: { value: string } }): void;
  onFocus(): void;
  onBlur(): void;
}

/** The FormGroup type class → the widget's design-property type (design-properties.json key). */
const DESIGN_TYPES: Readonly<Record<string, string>> = {
  "mx-textbox": "TextBox",
  "mx-textarea": "TextArea",
  "mx-checkbox": "CheckBox",
  "mx-radiobuttons": "RadioButtonGroup",
  "mx-datepicker": "DatePicker",
};

/**
 * Resolves an input widget. `typeClass` is what the compiler adds to the FormGroup
 * (mx-textbox, mx-textarea, …); `extraClasses` any further compiler class (`inline`, `label-after`).
 */
export function useInput(
  props: InputProps,
  typeClass: string,
  formattingInfo?: FormattingInfo,
  ...extraClasses: Array<string | false | undefined>
): ResolvedInput {
  const u = useUniversal(props, DESIGN_TYPES[typeClass]);
  const id = useElementId(u.widget);
  const form = useForm();
  const resolver = useDataResolver();
  const evaluator = useExpressionEvaluator();
  const resolveCaption = useCaptionResolver();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  /** The attribute's value when the control got focus: on blur, the on-change action runs only if it changed. */
  const atFocus = useRef<{ value: unknown } | undefined>(undefined);
  const caption = (c: Caption | undefined) => resolveCaption(c, u.widget, u.scope);
  const request: AttributeRequest = { attribute: props.attribute, formattingInfo, widget: u.widget, scope: u.scope, raw: props.raw };
  const runOnChange = () => {
    const action = props.raw?.onChangeAction as ModelJson | undefined;
    if (action) resolver.execute({ action, widget: u.widget, scope: u.scope, property: "onChangeEvent" });
  };
  const inert: TextEditing = { text: "", onChange: () => {}, onFocus: () => {}, onBlur: () => {} };
  const base = {
    widget: u.widget,
    id,
    groupClassName: joinClasses(u.className, typeClass, ...extraClasses),
    groupStyle: u.style,
    orientation: (form.labelWidth > 0 ? "horizontal" : "vertical") as Orientation,
    width: form.labelWidth,
    tabIndex: props.tabIndex ? props.tabIndex : undefined,
    ariaRequired: props.ariaRequired ? (true as const) : undefined,
    caption,
    hasScreenReaderLabel: props.screenReaderLabel !== undefined && props.screenReaderLabel !== "",
    readOnlyStyle: ((props.readOnlyStyle ?? "Inherit") === "Inherit" ? form.readOnlyStyle : props.readOnlyStyle!).toLowerCase() as
      | "control"
      | "text",
  };
  if (!u.visible) {
    return { ...base, visible: false, state: { displayValue: "" }, readOnly: true, label: undefined, screenReaderLabel: undefined, edit: inert, setValue: () => {} };
  }
  const state = resolver.attribute(request);
  const edit: TextEditing = {
    text: draft ?? state.displayValue,
    onFocus: () => {
      atFocus.current = { value: state.value };
      // The input's *On enter* action (model `onEnterAction`, compiled `onEnterEvent`), run as the
      // client runs it: when the control gets focus (TT-796).
      const enter = props.raw?.onEnterAction as ModelJson | undefined;
      if (enter && enter.$Type !== "Pages$NoClientAction") {
        resolver.execute({ action: enter, widget: u.widget, scope: u.scope, property: "onEnterEvent" });
      }
    },
    onChange: (event) => {
      const text = event.target.value;
      setDraft(text);
      resolver.setAttribute(request, { text, validate: false });
    },
    onBlur: () => {
      const before = atFocus.current;
      atFocus.current = undefined;
      if (draft === undefined) return;
      setDraft(undefined);
      // Every keystroke that parsed was written already, so this render's value is the typed one.
      const result = resolver.setAttribute(request, { text: draft });
      if (result.ok && before !== undefined && !sameValue(before.value, state.value)) runOnChange();
    },
  };
  const setValue = (value: unknown) => {
    if (resolver.setAttribute(request, { value }).ok) runOnChange();
  };
  const editableSetting = props.editable ?? "Always";
  let editable = editableSetting === "Always";
  if (editableSetting === "Conditional") {
    if (props.editabilityCondition === undefined) {
      throw new Error(`input "${props.name}": editable "Conditional" needs editabilityCondition`);
    }
    editable = evaluateBoolean(evaluator, { source: props.editabilityCondition, kind: "editable", widget: u.widget, scope: u.scope });
  }
  return {
    ...base,
    visible: true,
    label: caption(props.label),
    screenReaderLabel: caption(props.screenReaderLabel) || undefined,
    state,
    readOnly: !form.editable || !editable || state.readOnly === true,
    edit,
    setValue,
  };
}

/** Two attribute values are the same value (numbers and dates by value). */
function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Big && b instanceof Big) return a.eq(b);
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

/**
 * The effective max length: the model's `maxLengthCode` when positive; the attribute's own
 * length (from the resolver) when -1 (the default: "use the attribute's length"); none otherwise.
 */
export function effectiveMaxLength(maxLengthCode: number | undefined, state: AttributeState): number | undefined {
  const code = maxLengthCode ?? -1;
  if (code > 0) return code;
  if (code === -1) return state.maxLength;
  return undefined;
}
