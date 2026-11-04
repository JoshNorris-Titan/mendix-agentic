/**
 * Atlas_Core.PopupLayout — Atlas Core's popup layout, the one most popup pages use, reproduced from deployment/web/layouts/Atlas_Core.PopupLayout.js and rendered INSIDE the
 * runtime's popup window (./PopupWindow.tsx), the way the client opens a popup page:
 *
 *   <body> …
 *     div#mxui_widget_Window_0.modal-dialog.mx-window.mx-window-active   ← page classes ("" for this layout) + page Style
 *       div.modal-content.mx-window-content
 *         div.modal-header.mx-window-header › button.close + h4 {title}
 *         div.modal-body.mx-window-body
 *           div.mx-scrollcontainer.mx-scrollcontainer-horizontal.mx-scrollcontainer-fixed.mx-name-scrollContainer1
 *             div.mx-scrollcontainer-center.region-content › div.mx-scrollcontainer-wrapper
 *               div.mx-placeholder                                          ← Main: the page's content
 *       div.mx-resizer … ×8                                                 ← resizable
 *     div.mx-underlay                                                        ← modal
 *
 * No `.mx-page` (the client does not wrap popup pages in one — see ./PopupWindow.tsx).
 *
 * HOW A PAGE USES IT:
 *
 *   <PageContext.Provider value={{ qualifiedName: "Shop.Order_Edit" }}>
 *     <PopupLayout title="Edit order" popupResizable Main={<Container name="cntPage">…</Container>} />
 *   </PageContext.Provider>
 *
 * POPUP SIZE is not in the model JSON (pg_read_page) nor in the compiled page: the compiler writes
 * the page's pop-up settings into every opener's `openPage` action config — `width`, `height`,
 * `resizable`, `location` (deployment/web/pages/*.js). The props are named after the page's pop-up
 * properties. With no size there is no inline width/height: the theme's
 * `.mx-window { width: 600px; max-width: calc(100vw - 16px) }` and the content's height decide.
 */
import type { ReactNode } from "react";
import { usePage } from "../context.ts";
import { joinClasses } from "../components/universal.ts";
import { Placeholder } from "./Placeholder.tsx";
import { PopupWindow } from "./PopupWindow.tsx";
import { LayoutScope, PageContent } from "./scope.tsx";
import { ScrollContainer } from "./ScrollContainer.tsx";
import type { ContentLayoutProps } from "./SimpleLayouts.tsx";

export const POPUP_LAYOUT = "Atlas_Core.PopupLayout";

/** The layout's *Class* (none): popup pages' classes are just their own Class. */
export const POPUP_LAYOUT_CLASS = "";

export interface PopupLayoutProps extends ContentLayoutProps {
  /** The window caption: the page's *Title* (an opener may override it; the mirror shows the page's own). */
  title: string;
  /** *Pop-up width* in px; 0 / absent = auto. */
  popupWidth?: number;
  /** *Pop-up height* in px; 0 / absent = auto. */
  popupHeight?: number;
  /** *Pop-up resizable*. Default true. */
  popupResizable?: boolean;
  /** The opener's location: "modal" (default) or "popup" (no underlay). */
  location?: "modal" | "popup";
  /** Where the window goes. Default document.body (as the client); `null` renders in place. */
  portalTarget?: Element | null;
}

export function PopupLayout(props: PopupLayoutProps): ReactNode {
  const page = usePage();
  return (
    <PopupWindow
      title={props.title}
      classes={joinClasses(POPUP_LAYOUT_CLASS, props.class)}
      style={props.style}
      width={props.popupWidth}
      height={props.popupHeight}
      resizable={props.popupResizable ?? true}
      location={props.location}
      portalTarget={props.portalTarget}
    >
      <LayoutScope layout={POPUP_LAYOUT}>
        <ScrollContainer
          name="scrollContainer1"
          layoutMode="Headline"
          scrollBehavior="PerRegion"
          centerRegion={{
            class: "region-content",
            children: (
              <Placeholder name="Main">
                <PageContent page={page}>{props.Main}</PageContent>
              </Placeholder>
            ),
          }}
        />
      </LayoutScope>
    </PopupWindow>
  );
}
