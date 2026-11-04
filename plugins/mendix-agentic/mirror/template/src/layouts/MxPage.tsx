/**
 * MxPage — the element the CLIENT wraps around a page opened in the content area (not the layout,
 * not a widget). Read from the client's `Page` component (deployment/web/dist/chunks/index-*.js,
 * Mendix 11.12.2):
 *
 *   <div id="root">                                         ← index.html; not rendered by the mirror
 *     <div class="mx-page {page classes}" style="{page style}" data-focusindex="0">
 *       {the layout's content: its `Main` region, which fills the page's `Main` placeholder}
 *
 * "Page classes" is the compiled page's `classes` export: the layout's *Class* followed by the
 * page's own *Class* — e.g. every page on Atlas_Core.Atlas_TopBar has
 * "layout-atlas layout-atlas-responsive-topbar" (that layout's Class), and a page with a Class of
 * its own adds it after. A few hundred compiled theme rules key off these on `.mx-page`.
 *
 * Popups have no `.mx-page`: see ./PopupWindow.tsx.
 */
import type { CSSProperties, ReactNode } from "react";
import { joinClasses } from "../components/universal.ts";

export interface MxPageProps {
  /** Layout Class + page Class. */
  classes?: string;
  /** The page's Style. */
  style?: CSSProperties;
  children?: ReactNode;
}

export function MxPage(props: MxPageProps): ReactNode {
  return (
    <div className={joinClasses("mx-page", props.classes)} style={props.style} data-focusindex="0">
      {props.children}
    </div>
  );
}
