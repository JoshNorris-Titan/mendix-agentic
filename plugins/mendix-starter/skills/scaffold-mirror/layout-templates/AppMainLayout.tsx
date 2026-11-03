/**
 * __THEME__.Layout_Main — every normal page. Reproduced from
 * deployment/web/layouts/__THEME__.Layout_Main.js (layout Class: none).
 *
 *   cntShell (div.app-shell)
 *     btnSkipToMain (link, app-skip-link) → nanoflow Core.NACT_FocusMain
 *     cntHeader (header.app-header) › txtAppTitle, cntNav (nav.app-nav) › navMenu, btnSignOut (app-end)
 *     cntMain (main.app-main) › Main
 *
 * The compiled layout gates btnSkipToMain on the nanoflow's allowed roles (every Core role) and
 * btnSignOut on "a named user"; every mirror session is a named user in one of those roles, so both
 * always show. The menu is ../navigation.ts → RESPONSIVE_MENU.
 *
 * Shipped by the starter (scaffold-mirror/layout-templates/, copied by scripts/add-layouts.mjs);
 * first proven on Ameristar Orion X, 11.15.0, 2026-10-22.
 */
import type { ReactNode } from "react";
import { ActionButton } from "../../components/ActionButton.tsx";
import { Container } from "../../components/Container.tsx";
import { Text } from "../../components/Text.tsx";
import { MenuBar } from "../MenuBar.tsx";
import { MxPage } from "../MxPage.tsx";
import { RESPONSIVE_MENU } from "../navigation.ts";
import { LayoutScope } from "../scope.tsx";
import { MainPlaceholder, type ContentLayoutProps } from "../SimpleLayouts.tsx";

export const LAYOUT_MAIN = "__THEME__.Layout_Main";

export function AppMainLayout(props: ContentLayoutProps): ReactNode {
  return (
    <MxPage classes={props.class} style={props.style}>
      <LayoutScope layout={LAYOUT_MAIN}>
        <Container name="cntShell" class="app-shell">
          <ActionButton
            name="btnSkipToMain"
            class="app-skip-link"
            renderType="Link"
            action={{ $Type: "Pages$CallNanoflowClientAction", nanoflow: "Core.NACT_FocusMain" }}
          >
            Skip to main content
          </ActionButton>
          <Container name="cntHeader" renderMode="Header" class="app-header">
            <Text name="txtAppTitle" class="app-app-title">
              {__APP_TITLE__}
            </Text>
            <Container name="cntNav" renderMode="Nav" class="app-nav">
              <MenuBar name="navMenu" menu={RESPONSIVE_MENU} />
            </Container>
            <ActionButton name="btnSignOut" class="app-end" action={{ $Type: "Pages$SignOutClientAction" }}>
              Sign out
            </ActionButton>
          </Container>
          <Container name="cntMain" renderMode="Main" class="app-main">
            <MainPlaceholder>{props.Main}</MainPlaceholder>
          </Container>
        </Container>
      </LayoutScope>
    </MxPage>
  );
}
