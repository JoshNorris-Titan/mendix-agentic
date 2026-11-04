/**
 * HTMLElement — the *HTML Element* pluggable widget (com.mendix.widget.web.htmlelement.HTMLElement).
 * Golden: deployment/web/widgets/com/mendix/widget/web/htmlelement/HTMLElement.mjs:
 *
 *   <{tag} class="widget-html-element mx-name-X {class}" style={style} {attributes}>
 *     {innerHTML (sanitized by DOMPurify) | the container widgets}
 *   </{tag}>
 *
 * Reproduced: a fixed tag (or *Custom tag*), *Content mode* innerHTML or container, no repeat, no
 * attributes, no events — the one use seen (a login link in a snippet, measured on 11.12.2). Anything else throws.
 * DIVERGENCE: the HTML is not sanitized (the mirror has no DOMPurify); the content is the model's own
 * literal, so the markup is the same unless it holds something DOMPurify would strip.
 */
import { createElement, type ReactNode } from "react";
import type { ModelJson } from "../../context.ts";
import { useCaptionResolver, type Caption } from "../caption.ts";
import { joinClasses, useUniversal, type UniversalProps } from "../universal.ts";

export interface HTMLElementProps extends UniversalProps {
  tagName: string;
  tagNameCustom?: string;
  tagUseRepeat?: boolean;
  tagContentMode: "innerHTML" | "container";
  tagContentHTML?: Caption;
  tagContentContainer?: ReactNode;
  tagContentRepeatContainer?: ReactNode;
  attributes?: ReadonlyArray<ModelJson>;
  events?: ReadonlyArray<ModelJson>;
  tabIndex?: number;
  editable?: string;
}

export function HTMLElement(props: HTMLElementProps): ReactNode {
  const u = useUniversal(props);
  const resolveCaption = useCaptionResolver();
  if (!u.visible) return null;
  if (props.tagUseRepeat) throw new Error(`HTMLElement "${props.name}": repeat mode is not reproduced`);
  if ((props.attributes ?? []).length || (props.events ?? []).length) throw new Error(`HTMLElement "${props.name}": attributes and events are not reproduced`);
  const tag = props.tagName === "__customTag__" ? (props.tagNameCustom ?? "div") : props.tagName;
  const base = { className: joinClasses("widget-html-element", u.className), style: u.style ?? {} };
  if (props.tagContentMode === "innerHTML") {
    const html = props.tagContentHTML !== undefined ? (resolveCaption(props.tagContentHTML, u.widget, u.scope) ?? "") : "";
    return createElement(tag, { ...base, dangerouslySetInnerHTML: { __html: html } });
  }
  return createElement(tag, base, props.tagContentContainer);
}
