/**
 * Placeholder — a layout's *Placeholder* (Forms$Placeholder), where a page's content goes.
 * Golden: mendix/widgets/web/Placeholder.js — `<div class="mx-placeholder">{content}</div>`.
 *
 * The real widget renders no `mx-name-*` class, no Class and no Style (it reads only `content`),
 * so this takes only the placeholder's name (the slot a page's `Pages$Content.slot` fills, e.g.
 * "Main") and the content.
 */
import type { ReactNode } from "react";

export interface PlaceholderProps {
  /** The placeholder's name, e.g. "Main" — the page's content slot. Not rendered. */
  name: string;
  children?: ReactNode;
}

export function Placeholder(props: PlaceholderProps): ReactNode {
  return <div className="mx-placeholder">{props.children}</div>;
}
