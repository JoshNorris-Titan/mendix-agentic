/**
 * TextArea — Studio Pro *Text area* (Pages$TextArea), inside its FormGroup (`mx-textarea`).
 * Contract §3; golden: FormGroup.js + TextArea.js.
 *
 *   <textarea id class="form-control mx-textarea-input [mx-textarea-noresize]" [maxlength]
 *             [placeholder] [disabled] [aria-*]>{value}</textarea>
 *   <label class="mx-textarea-counter">{counter}</label>   ← max length + counter message, not read-only
 *   read-only as text: <div class="form-control-static">{value, or U+00A0}</div>
 *
 * Height: the real TextArea (react-textarea-autosize) measures a hidden clone and writes an
 * inline `height: …px !important` in a layout effect — min = max = *Number of lines* rows, or
 * min 2 / no max when it grows automatically. That inline height is what a real textarea looks
 * like, so the mirror ports the same measurement (`useAutosize` below). In jsdom the computed
 * `box-sizing` is empty and both the real widget and the port skip it, so goldens see no style.
 *
 * *Number of lines* 0 is taken to mean "grow automatically": the three compiled TextAreas with
 * `autoGrow={true}` are exactly the three that pass no `numberOfLines` (marketplace pages; their
 * model JSON was not read). Behaviour props go in `raw`.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Caption } from "./caption.ts";
import { EMPTY_CAPTION } from "./Text.tsx";
import { ariaLabel, FormGroup, validationAria, ValidationMessage } from "./FormGroup.tsx";
import { effectiveMaxLength, useInput, type InputProps } from "./input.ts";
import { joinClasses } from "./universal.ts";

export interface TextAreaProps extends InputProps {
  /** *Number of lines*. Default 5; 0 = grow automatically. */
  numberOfLines?: number;
  /** *Placeholder* (model `ct:placeholderTemplate`); rendered only when non-empty. */
  placeholder?: Caption;
  /** *Maximum length*: -1 (default) = the attribute's length, N > 0 = N. */
  maxLengthCode?: number;
  /** *Counter message* (model `t:counterMessage`), `{1}` = current length, `{2}` = max length. */
  counterMessage?: string;
}

export function TextArea(props: TextAreaProps): ReactNode {
  const r = useInput(props, "mx-textarea");
  const ref = useRef<HTMLTextAreaElement>(null);
  const lines = props.numberOfLines ?? 5;
  const autoGrow = lines === 0;
  useAutosize(ref, autoGrow ? 2 : lines, autoGrow ? undefined : lines);
  if (!r.visible) return null;
  const { state, id } = r;
  const maxLength = effectiveMaxLength(props.maxLengthCode, state);
  const value = r.edit.text;
  const control =
    r.readOnly && r.readOnlyStyle !== "control" ? (
      <div className="form-control-static">{value || EMPTY_CAPTION}</div>
    ) : (
      <textarea
        ref={ref}
        id={id}
        className={joinClasses("form-control", "mx-textarea-input", !autoGrow && "mx-textarea-noresize")}
        value={value}
        onChange={r.edit.onChange}
        onFocus={r.edit.onFocus}
        onBlur={r.edit.onBlur}
        tabIndex={r.tabIndex}
        maxLength={maxLength}
        placeholder={r.caption(props.placeholder) || undefined}
        disabled={r.readOnly}
        {...ariaLabel(r.screenReaderLabel)}
        {...validationAria(state.validation, id)}
        aria-required={r.ariaRequired}
      />
    );
  const counter =
    !r.readOnly && maxLength && props.counterMessage ? (
      <label className="mx-textarea-counter">
        {props.counterMessage.replace("{1}", String(value.length)).replace("{2}", String(maxLength))}
      </label>
    ) : null;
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
      {counter}
      <ValidationMessage id={id} validation={state.validation} />
    </FormGroup>
  );
}

// ---------------------------------------------------------------------------------- autosize
// A port of the measurement in the real TextArea.js (react-textarea-autosize, as bundled by
// Mendix 11.12.2): same sizing properties, same hidden-clone technique, same rounding.

const HIDDEN_TEXTAREA_STYLE: Record<string, string> = {
  "min-height": "0",
  "max-height": "none",
  height: "0",
  visibility: "hidden",
  overflow: "hidden",
  position: "absolute",
  "z-index": "-1000",
  top: "0",
  right: "0",
  display: "block",
};

const SIZING_STYLE = [
  "borderBottomWidth",
  "borderLeftWidth",
  "borderRightWidth",
  "borderTopWidth",
  "boxSizing",
  "fontFamily",
  "fontSize",
  "fontStyle",
  "fontWeight",
  "letterSpacing",
  "lineHeight",
  "paddingBottom",
  "paddingLeft",
  "paddingRight",
  "paddingTop",
  "tabSize",
  "textIndent",
  "textRendering",
  "textTransform",
  "width",
  "wordBreak",
  "wordSpacing",
  "scrollbarGutter",
] as const;

interface SizingData {
  sizingStyle: Record<string, string>;
  paddingSize: number;
  borderSize: number;
}

let hiddenTextarea: HTMLTextAreaElement | null = null;

function forceHiddenStyles(node: HTMLElement): void {
  for (const key of Object.keys(HIDDEN_TEXTAREA_STYLE)) node.style.setProperty(key, HIDDEN_TEXTAREA_STYLE[key]!, "important");
}

function getSizingData(node: HTMLElement): SizingData | null {
  const style = window.getComputedStyle(node);
  if (style === null) return null;
  const sizingStyle: Record<string, string> = {};
  for (const prop of SIZING_STYLE) sizingStyle[prop] = (style as unknown as Record<string, string>)[prop] ?? "";
  if (sizingStyle.boxSizing === "") return null;
  return {
    sizingStyle,
    paddingSize: parseFloat(sizingStyle.paddingBottom!) + parseFloat(sizingStyle.paddingTop!),
    borderSize: parseFloat(sizingStyle.borderBottomWidth!) + parseFloat(sizingStyle.borderTopWidth!),
  };
}

function getHeight(node: HTMLTextAreaElement, sizing: SizingData): number {
  const height = node.scrollHeight;
  return sizing.sizingStyle.boxSizing === "border-box" ? height + sizing.borderSize : height - sizing.paddingSize;
}

function calculateNodeHeight(sizing: SizingData, value: string, minRows: number, maxRows: number): number {
  if (!hiddenTextarea) {
    hiddenTextarea = document.createElement("textarea");
    hiddenTextarea.setAttribute("tabindex", "-1");
    hiddenTextarea.setAttribute("aria-hidden", "true");
    forceHiddenStyles(hiddenTextarea);
  }
  if (hiddenTextarea.parentNode === null) document.body.appendChild(hiddenTextarea);
  const { paddingSize, borderSize, sizingStyle } = sizing;
  const borderBox = sizingStyle.boxSizing === "border-box";
  for (const key of Object.keys(sizingStyle)) (hiddenTextarea.style as unknown as Record<string, string>)[key] = sizingStyle[key]!;
  forceHiddenStyles(hiddenTextarea);
  hiddenTextarea.value = value;
  let height = getHeight(hiddenTextarea, sizing);
  hiddenTextarea.value = value;
  height = getHeight(hiddenTextarea, sizing);
  hiddenTextarea.value = "x";
  const rowHeight = hiddenTextarea.scrollHeight - paddingSize;
  let minHeight = rowHeight * minRows;
  if (borderBox) minHeight = minHeight + paddingSize + borderSize;
  height = Math.max(minHeight, height);
  let maxHeight = rowHeight * maxRows;
  if (borderBox) maxHeight = maxHeight + paddingSize + borderSize;
  return Math.min(maxHeight, height);
}

function useAutosize(ref: { current: HTMLTextAreaElement | null }, minRows: number, maxRows: number | undefined): void {
  const heightRef = useRef(0);
  const resize = () => {
    const node = ref.current;
    if (!node) return;
    const sizing = getSizingData(node);
    if (!sizing) return;
    const height = calculateNodeHeight(sizing, node.value || node.placeholder || "x", minRows, maxRows ?? Number.POSITIVE_INFINITY);
    if (heightRef.current !== height) {
      heightRef.current = height;
      node.style.setProperty("height", `${height}px`, "important");
    }
  };
  // Like the original: re-measure after every render, on window resize and when fonts load.
  useLayoutEffect(resize);
  useLayoutEffect(() => {
    window.addEventListener("resize", resize);
    const fonts = (document as Document & { fonts?: EventTarget }).fonts;
    fonts?.addEventListener("loadingdone", resize);
    return () => {
      window.removeEventListener("resize", resize);
      fonts?.removeEventListener("loadingdone", resize);
    };
  });
}
