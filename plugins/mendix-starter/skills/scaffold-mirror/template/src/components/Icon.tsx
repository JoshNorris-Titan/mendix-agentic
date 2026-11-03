/**
 * Icon — the value of a Studio Pro *Icon* property (buttons; later tabs, images). Not a widget of
 * its own, so it takes no universal props. Contract §3 "Icons"; golden: components/web/Icon.js,
 * rendered through the real ActionButton.
 *
 *   icon-collection icon → <span class="{collection class} mx-icon-{name}" aria-hidden="true">
 *   glyphicon            → <span class="glyphicon {iconClass}" aria-hidden="true">
 *   image                → <img src="{iconUrl}" alt="">
 *
 * `IconValue` is model-first:
 * - `Pages$IconCollectionIcon` is its `image` reference as a string, e.g. "Atlas_Core.Atlas.add".
 *   The collection → class table is `ICON_COLLECTIONS`, verified against the compiled pages
 *   (`Atlas_Core.Atlas.add` → `mx-icon-lined mx-icon-add`, `Atlas_Core.Atlas_Filled.pencil` →
 *   `mx-icon-filled mx-icon-pencil`). An unknown collection throws.
 * - `Pages$GlyphIcon` and `Pages$ImageIcon` carry the model value AND the compiled rendering,
 *   because the mapping (a Bootstrap code table; an image collection's file) is not in the model
 *   JSON. Neither is used on a Main or Core page (only marketplace modules).
 */
import type { ReactNode } from "react";

/** Icon-collection module.name → the class the compiler puts before `mx-icon-{icon}`. */
export const ICON_COLLECTIONS: Readonly<Record<string, string>> = {
  "Atlas_Core.Atlas": "mx-icon-lined",
  "Atlas_Core.Atlas_Filled": "mx-icon-filled",
};

export type IconValue =
  /** Pages$IconCollectionIcon — the model's `image`, e.g. "Atlas_Core.Atlas.add". */
  | string
  /** Pages$GlyphIcon — the model's `code`, and the glyphicon class it compiles to. */
  | { glyph: number; iconClass: string }
  /** Pages$ImageIcon — the model's `image`, and the URL it compiles to. */
  | { image: string; iconUrl: string };

/** The class list an icon-collection icon compiles to. */
export function iconCollectionClass(image: string): string {
  const dot = image.lastIndexOf(".");
  const collection = dot > 0 ? image.slice(0, dot) : "";
  const icon = image.slice(dot + 1);
  const prefix = ICON_COLLECTIONS[collection];
  if (!prefix || !icon) {
    throw new Error(`icon "${image}": unknown icon collection "${collection}" (known: ${Object.keys(ICON_COLLECTIONS).join(", ")})`);
  }
  return `${prefix} mx-icon-${icon}`;
}

export interface IconProps {
  icon: IconValue;
}

export function Icon({ icon }: IconProps): ReactNode {
  if (typeof icon === "string") return <span className={iconCollectionClass(icon)} aria-hidden={true} />;
  if ("glyph" in icon) return <span className={`glyphicon ${icon.iconClass}`} aria-hidden={true} />;
  return <img src={icon.iconUrl} alt="" />;
}
