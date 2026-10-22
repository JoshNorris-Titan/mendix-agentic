/**
 * __THEME__.Layout_Popup and __THEME__.Layout_ModalPopup — the two popup layouts. Reproduced
 * from deployment/web/layouts/__THEME__.Layout_{Popup,ModalPopup}.js (layout Class: none); both
 * are the same tree inside the runtime's popup window:
 *
 *   cntPopup (div.app-popup) › Main
 *
 * Their pages are opened by microflows (Show page), which open a Popup layout as "popup" and a
 * Modal popup layout as "modal" unless the opener says otherwise.
 *
 * Shipped by the starter (scaffold-mirror/layout-templates/, copied by scripts/add-layouts.mjs);
 * first proven on Ameristar Orion X, 11.15.0, 2026-10-22.
 */
import type { ReactNode } from "react";
import { Container } from "../../components/Container.tsx";
import { joinClasses } from "../../components/universal.ts";
import type { PopupLayoutProps } from "../PopupLayout.tsx";
import { PopupWindow } from "../PopupWindow.tsx";
import { LayoutScope } from "../scope.tsx";
import { MainPlaceholder } from "../SimpleLayouts.tsx";

export const LAYOUT_POPUP = "__THEME__.Layout_Popup";
export const LAYOUT_MODAL_POPUP = "__THEME__.Layout_ModalPopup";

function AppPopupFrame(props: PopupLayoutProps & { layout: string; defaultLocation: "popup" | "modal" }): ReactNode {
  return (
    <PopupWindow
      title={props.title}
      classes={joinClasses(props.class)}
      style={props.style}
      width={props.popupWidth}
      height={props.popupHeight}
      resizable={props.popupResizable ?? true}
      location={props.location ?? props.defaultLocation}
      portalTarget={props.portalTarget}
    >
      <LayoutScope layout={props.layout}>
        <Container name="cntPopup" class="app-popup">
          <MainPlaceholder>{props.Main}</MainPlaceholder>
        </Container>
      </LayoutScope>
    </PopupWindow>
  );
}

export function AppPopupLayout(props: PopupLayoutProps): ReactNode {
  return <AppPopupFrame {...props} layout={LAYOUT_POPUP} defaultLocation="popup" />;
}

export function AppModalPopupLayout(props: PopupLayoutProps): ReactNode {
  return <AppPopupFrame {...props} layout={LAYOUT_MODAL_POPUP} defaultLocation="modal" />;
}
