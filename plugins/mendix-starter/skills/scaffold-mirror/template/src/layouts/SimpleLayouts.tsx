/**
 * Generic layout helpers, and the Atlas Core popup layout without a header.
 *
 * Extracted from Titan Time's mirror. Titan's own layouts (its top bar, blank and popup layouts)
 * and the Marketplace layouts it used (MxModelReflection, DocumentGeneration) were left behind:
 * each app writes its OWN layout components in `src/layouts/app/` (see the header there), from
 * its compiled layouts in `deployment/web/layouts/*.js`, using these helpers.
 *
 * A layout's *Class* goes where the client puts it: on `.modal-dialog` for a popup, on
 * `.mx-page` for a content page — in both cases before the page's own *Class*.
 */
import type { CSSProperties, ReactNode } from "react";
import { usePage } from "../context.ts";
import { joinClasses } from "../components/universal.ts";
import { Placeholder } from "./Placeholder.tsx";
import { PopupWindow } from "./PopupWindow.tsx";
import { LayoutScope, PageContent } from "./scope.tsx";
import { ScrollContainer } from "./ScrollContainer.tsx";
import type { PopupLayoutProps } from "./PopupLayout.tsx";

/** The props every content (non-popup) layout component takes. */
export interface ContentLayoutProps {
  /** The page's content for the layout's `Main` placeholder (the page's `Pages$Content` with slot "Main"). */
  Main?: ReactNode;
  /** The page's own *Class* — appended after the layout's Class on `.mx-page`. */
  class?: string;
  /** The page's *Style* — on `.mx-page`. */
  style?: CSSProperties;
}

export const POPUP_LAYOUT_NOHEADER = "Atlas_Core.PopupLayout_noheader";
/** The layout *Class* (compiled `PopupLayout_noheader.js` → `class: "noheader"`). */
export const POPUP_LAYOUT_NOHEADER_CLASS = "noheader";

/** The `Main` placeholder with the page's own context restored around its content. */
export function MainPlaceholder({ children }: { children?: ReactNode }): ReactNode {
  const page = usePage();
  return (
    <Placeholder name="Main">
      <PageContent page={page}>{children}</PageContent>
    </Placeholder>
  );
}

/** A popup layout whose content is one scroll container around the `Main` placeholder. */
export function ScrollPopup(props: PopupLayoutProps & { layout: string; layoutClass: string }): ReactNode {
  return (
    <PopupWindow
      title={props.title}
      classes={joinClasses(props.layoutClass, props.class)}
      style={props.style}
      width={props.popupWidth}
      height={props.popupHeight}
      resizable={props.popupResizable ?? true}
      location={props.location}
      portalTarget={props.portalTarget}
    >
      <LayoutScope layout={props.layout}>
        <ScrollContainer
          name="scrollContainer1"
          layoutMode="Headline"
          scrollBehavior="PerRegion"
          centerRegion={{ class: "region-content", children: <MainPlaceholder>{props.Main}</MainPlaceholder> }}
        />
      </LayoutScope>
    </PopupWindow>
  );
}

export function PopupLayoutNoHeader(props: PopupLayoutProps): ReactNode {
  return <ScrollPopup {...props} layout={POPUP_LAYOUT_NOHEADER} layoutClass={POPUP_LAYOUT_NOHEADER_CLASS} />;
}
