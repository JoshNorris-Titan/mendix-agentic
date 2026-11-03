/**
 * Text — Studio Pro *Text* (Pages$DynamicText). Contract §2 (tier 0):
 *   <{span|p|h1–h6} class="mx-text mx-name-X {class}">{caption}</…>
 * The caption goes through Mendix's InlineText: an empty caption renders a single U+00A0, so
 * `:empty` never matches a Text (contract §1 rule 5). Golden: mendix/widgets/web/Text.js.
 *
 * Props use the model's names and values:
 * - `renderMode` is the model's enumeration: Text → span, Paragraph → p, H1–H6 → h1–h6.
 *   Verified by pairing compiled Texts with model JSON by name: Text→span (475),
 *   Paragraph→p (28), H1→h1 (19), H2→h2 (14), H3→h3 (38), H4→h4 (37), H5→h5 (19). H6 is not
 *   used in the app (inferred).
 * - `children` is the caption (model `ct:content`): plain text or a template with parameters
 *   (./caption.ts).
 */
import { createElement, type ReactNode } from "react";
import { useCaptionResolver, type Caption } from "./caption.ts";
import { joinClasses, useUniversal, type UniversalProps } from "./universal.ts";

/** Studio Pro *Render mode* for a Text (TextRenderMode). */
export type TextRenderMode = "Text" | "Paragraph" | "H1" | "H2" | "H3" | "H4" | "H5" | "H6";

/** The element each render mode compiles to. */
export const TEXT_TAGS: Readonly<Record<TextRenderMode, string>> = {
  Text: "span",
  Paragraph: "p",
  H1: "h1",
  H2: "h2",
  H3: "h3",
  H4: "h4",
  H5: "h5",
  H6: "h6",
};

/** What InlineText renders for an empty caption: one U+00A0 (NO-BREAK SPACE). */
export const EMPTY_CAPTION = String.fromCharCode(0xa0);

export interface TextProps extends UniversalProps {
  /** *Render mode*. Default "Text" (a span). */
  renderMode?: TextRenderMode;
  /** The caption (model `ct:content`). */
  children?: Caption;
}

export function Text(props: TextProps): ReactNode {
  const u = useUniversal(props, "DynamicText");
  const caption = useCaptionResolver();
  if (!u.visible) return null;
  const mode = props.renderMode ?? "Text";
  const tag = TEXT_TAGS[mode];
  if (!tag) throw new Error(`Text "${props.name}": renderMode "${mode as string}" is not a Studio Pro value (Text, Paragraph, H1–H6)`);
  const text = caption(props.children, u.widget, u.scope);
  return createElement(
    tag,
    { className: joinClasses("mx-text", u.className), style: u.style },
    text !== undefined && text.length > 0 ? text : EMPTY_CAPTION,
  );
}
