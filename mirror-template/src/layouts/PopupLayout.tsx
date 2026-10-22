/**
 * Atlas_Core.PopupLayout — the layout of 104 of Titan Time's popup pages (Customer_NewEdit, …),
 * reproduced from deployment/web/layouts/Atlas_Core.PopupLayout.js and rendered INSIDE the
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
 * HOW A PAGE USES IT (S5):
 *
 *   <PageContext.Provider value={{ qualifiedName: "Main.Customer_NewEdit" }}>
 *     <PopupLayout title="Customer New Edit" popupResizable Main={<Container name="cntPage">…</Container>} />
 *   </PageContext.Provider>
 *
 * POPUP SIZE is not in the model JSON (pg_read_page) nor in the compiled page: the compiler writes
 * the page's pop-up settings into every opener's `openPage` action config — `width`, `height`,
 * `resizable` (deployment/web/pages/*.js: 76 × resizable only, 8 × width 1000, 5 × width 1200,
 * 4 × not resizable). Customer_NewEdit's three openers (Main.TitanManagerDashboard ×2,
 * Main.CustomerDetailsPopup.image5) all pass
 * `"location": "modal", "resizable": true` and no size: so no inline width/height, and the theme's
 * `.mx-window { width: 600px; max-width: calc(100vw - 16px) }` plus the content's height decide.
 * The props are named after the page's pop-up properties.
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
  /** The window caption: the page's *Title* (the opener may override it; none does in this app). */
  title: string;
  /** *Pop-up width* in px; 0 / absent = auto. */
  popupWidth?: number;
  /** *Pop-up height* in px; 0 / absent = auto. */
  popupHeight?: number;
  /** *Pop-up resizable*. Default true (Customer_NewEdit's value). */
  popupResizable?: boolean;
  /** The opener's location: "modal" (default; all of Customer_NewEdit's openers) or "popup" (no underlay). */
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
