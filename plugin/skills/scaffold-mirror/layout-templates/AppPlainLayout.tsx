/**
 * __THEME__.Layout_Plain — pages with no menu (the first-login password change, in-app error
 * pages). Reproduced from deployment/web/layouts/__THEME__.Layout_Plain.js (layout Class: none).
 *
 *   cntPlain (div.app-plain) › cntPlainMain (main) › Main
 *
 * Shipped by the starter (scaffold-mirror/layout-templates/, copied by scripts/add-layouts.mjs);
 * first proven on Ameristar Orion X, 11.15.0, 2026-10-22.
 */
import type { ReactNode } from "react";
import { Container } from "../../components/Container.tsx";
import { MxPage } from "../MxPage.tsx";
import { LayoutScope } from "../scope.tsx";
import { MainPlaceholder, type ContentLayoutProps } from "../SimpleLayouts.tsx";

export const LAYOUT_PLAIN = "__THEME__.Layout_Plain";

export function AppPlainLayout(props: ContentLayoutProps): ReactNode {
  return (
    <MxPage classes={props.class} style={props.style}>
      <LayoutScope layout={LAYOUT_PLAIN}>
        <Container name="cntPlain" class="app-plain">
          <Container name="cntPlainMain" renderMode="Main">
            <MainPlaceholder>{props.Main}</MainPlaceholder>
          </Container>
        </Container>
      </LayoutScope>
    </MxPage>
  );
}
