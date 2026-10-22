/**
 * Label — Studio Pro *Label* (Pages$Label). Contract §2 (tier 0):
 *   <label id="{id}" class="mx-name-X {class}">{caption}</label>
 * The caption goes through InlineText, so an empty caption renders one U+00A0 (contract §1
 * rule 5). The `id` is the widget's DerivedUniqueIdProperty (see universal.ts for the mirror's
 * deterministic ids). Golden: mendix/widgets/web/Label.js.
 */
import type { ReactNode } from "react";
import { EMPTY_CAPTION } from "./Text.tsx";
import { useElementId, useUniversal, type UniversalProps } from "./universal.ts";

export interface LabelProps extends UniversalProps {
  /** The caption (model `t:caption`): a plain translatable text, never a template — all 107 compiled
   *  Labels pass it as TextProperty. */
  children?: string;
}

export function Label(props: LabelProps): ReactNode {
  const u = useUniversal(props, "Label");
  const id = useElementId(u.widget);
  if (!u.visible) return null;
  const caption = props.children;
  return (
    <label id={id} className={u.className} style={u.style}>
      {caption !== undefined && caption.length > 0 ? caption : EMPTY_CAPTION}
    </label>
  );
}
