/**
 * S1 test page, served by `vite dev` at /test/suite/S1/page/index.html?class=<cls> and driven by
 * test/suite/S1/hot-swap.browser.test.ts (Playwright, the mirror's own dev server only).
 *
 * Not a mirrored page: it renders two texts carrying the class the test picked from this app's theme
 * (`?class=`, see ../theme-picks.ts → pickColourRule), so the stylesheet pipeline has a real element
 * whose computed colour follows one rule of the theme's SCSS. Library components only.
 */
import { createRoot } from "react-dom/client";
import { Container } from "../../../../src/components/Container.tsx";
import { Text } from "../../../../src/components/Text.tsx";
import { installMirrorStylesheets } from "../../../../theme/client.ts";

const probeClass = new URLSearchParams(window.location.search).get("class") ?? "";

function Probes() {
  return (
    <Container name="cntPage">
      <Text name="probeOne" class={probeClass} renderMode="Paragraph">
        A probe text
      </Text>
      <Text name="probeTwo" class={probeClass} renderMode="Paragraph">
        Another probe text
      </Text>
    </Container>
  );
}

const host = document.getElementById("root");
if (!host) throw new Error("page has no #root");
createRoot(host).render(<Probes />);
installMirrorStylesheets().catch((err: unknown) => {
  console.error(err);
});
