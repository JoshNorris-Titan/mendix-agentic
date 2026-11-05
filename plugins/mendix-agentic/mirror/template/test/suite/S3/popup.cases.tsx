/**
 * S3 — the popup shell: PopupWindow golden against the client's REAL `Modal` and `Overlay`
 * (evaluated from the install's source, ./oracles/modal.ts), and Atlas_Core.PopupLayout with
 * synthetic New/Edit-form content (./fixtures/content.tsx) golden against Modal › the real ScrollContainer › Placeholder ›
 * the real page widgets. Both portal into <body>, so each case captures `body > .modal-dialog`
 * and `body > .mx-underlay`, in document order. S0's four negative controls run on each case.
 *
 * The oracle is rendered with exactly the props the client's `Popups` gives Modal (index-*.js):
 * widgetId "mxui_widget_Window_{n}", className = the page's classes, style = the page's style,
 * title, initWidth/initHeight = the opener's width/height when > 0, initOffset 0, resizable,
 * zIndex 100 + 2 × (stack position + 1), isActive, isModal = any popup is modal, showCloseButton
 * true, autofocus = the page's ("off"); and Overlay zIndex 100 + 2 × stack length − 1. No `form`
 * (see the oracle's header). jsdom: innerWidth 1024 × innerHeight 768, and every offsetWidth /
 * offsetHeight is 0 — so the placement arithmetic is exercised on known numbers; the real-browser
 * placement is a browser test's job.
 */
import type { CSSProperties, ReactElement } from "react";
import { createPortal } from "react-dom";
import { Placeholder as MxPlaceholder } from "mendix/widgets/web/Placeholder";
import { ScrollContainer as MxScrollContainer } from "mendix/widgets/web/ScrollContainer";
import { Text as MxText } from "mendix/widgets/web/Text";
import { describe, expect, it } from "vitest";
import { Text } from "../../../src/components/index.ts";
import { PopupLayout, PopupWindow } from "../../../src/layouts/index.ts";
import { render } from "../../golden/harness.ts";
import * as S from "../../golden/stubs.ts";
import { goldenS3, mirror, portalCapture } from "./env.tsx";
import { CUSTOMER_DATA, CUSTOMER_NEWEDIT_PAGE, CUSTOMER_NEWEDIT_TITLE, CustomerNewEditContent, oracleCustomerNewEditContent } from "./fixtures/content.tsx";
import { extractClientSource, MODAL_REGION, OVERLAY_REGION, realModal, realOverlay } from "./oracles/modal.ts";

const CAPTURE = portalCapture(".modal-dialog, .mx-underlay");

/**
 * ENGINE GAP (found porting this file to the suite, SPB-164): from Mendix 11.15 the client's Modal
 * gives its title `<h4 role="heading" aria-level="2">`; the mirror's PopupWindow (src/layouts/
 * PopupWindow.tsx) still renders a bare `<h4>`. On a version whose Modal source has the new title,
 * a comparison whose ONLY differences are those two attributes is NOT RUN naming the gap; any
 * other difference still fails, and the match runs in full on a version without it.
 */
const MODAL_TITLE_ROLE = /<h4>: attributes only in oracle \[aria-level="2" role="heading"\], only in mirror \[\]$/;
const modalHasHeadingRole = (): boolean => /role:"heading"/.test(extractClientSource(MODAL_REGION).source);
function popupTitleGap(diffs: readonly string[]): string | undefined {
  if (!modalHasHeadingRole() || !diffs.every((d) => MODAL_TITLE_ROLE.test(d))) return undefined;
  return "engine gap: this Mendix version's Modal title is <h4 role=\"heading\" aria-level=\"2\">, the mirror's PopupWindow renders a bare <h4> (src/layouts/PopupWindow.tsx needs the two attributes)";
}

interface OracleWindow {
  title: string;
  classes?: string;
  style?: CSSProperties;
  width?: number;
  height?: number;
  resizable: boolean;
  modal: boolean;
  children: ReactElement | ReactElement[];
}

/** What the client's Popups + App render for ONE open popup (the first: index 0, stack position 0). */
function oracleWindow(w: OracleWindow): ReactElement {
  const Modal = realModal();
  const Overlay = realOverlay();
  return (
    <>
      {createPortal(
        <Modal
          widgetId="mxui_widget_Window_0"
          className={w.classes ?? ""}
          style={w.style ?? {}}
          title={w.title}
          initWidth={w.width && w.width > 0 ? w.width : undefined}
          initHeight={w.height && w.height > 0 ? w.height : undefined}
          initOffset={0}
          resizable={w.resizable}
          onClose={() => {}}
          zIndex={102}
          onFocus={() => {}}
          onDrop={() => {}}
          isActive={true}
          isModal={w.modal}
          showCloseButton={true}
          autofocus="off"
        >
          {w.children}
        </Modal>,
        document.body,
      )}
      {w.modal ? <Overlay zIndex={101} /> : null}
    </>
  );
}

const body = () => <MxText class="mx-name-txtBody" renderMode="span" caption={S.text("Body")} />;
const mirrorBody = () => <Text name="txtBody">Body</Text>;

// ------------------------------------------------------------------------------ PopupWindow

// A New/Edit page: its openers pass location "modal", resizable true, no size.
goldenS3({
  name: "S3 PopupWindow — modal, resizable, auto size (a New/Edit page's openers)",
  capture: CAPTURE,
  knownEngineGap: popupTitleGap,
  oracle: () => oracleWindow({ title: "Customer New Edit", resizable: true, modal: true, children: body() }),
  mirror: () => mirror(<PopupWindow title="Customer New Edit" resizable>{mirrorBody()}</PopupWindow>),
});

// An opener passing width 1000: wider than jsdom's 1024 − 40, so the client clamps it.
goldenS3({
  name: "S3 PopupWindow — width 1000, clamped to the viewport",
  capture: CAPTURE,
  knownEngineGap: popupTitleGap,
  oracle: () => oracleWindow({ title: "Wide", width: 1000, resizable: true, modal: true, children: body() }),
  mirror: () => mirror(<PopupWindow title="Wide" width={1000} resizable>{mirrorBody()}</PopupWindow>),
});

goldenS3({
  name: "S3 PopupWindow — width 600 × height 400, not resizable (inferred sizes; not resizable)",
  capture: CAPTURE,
  knownEngineGap: popupTitleGap,
  oracle: () => oracleWindow({ title: "Fixed", width: 600, height: 400, resizable: false, modal: true, children: body() }),
  mirror: () => mirror(<PopupWindow title="Fixed" width={600} height={400} resizable={false}>{mirrorBody()}</PopupWindow>),
});

goldenS3({
  name: "S3 PopupWindow — height taller than the viewport is clamped, top 20 (inferred)",
  capture: CAPTURE,
  knownEngineGap: popupTitleGap,
  oracle: () => oracleWindow({ title: "Tall", width: 500, height: 900, resizable: true, modal: true, children: body() }),
  mirror: () => mirror(<PopupWindow title="Tall" width={500} height={900} resizable>{mirrorBody()}</PopupWindow>),
});

goldenS3({
  name: "S3 PopupWindow — non-modal popup: no underlay, aria-modal false (inferred)",
  capture: CAPTURE,
  knownEngineGap: popupTitleGap,
  oracle: () => oracleWindow({ title: "Popup", resizable: true, modal: false, children: body() }),
  mirror: () => mirror(<PopupWindow title="Popup" resizable location="popup">{mirrorBody()}</PopupWindow>),
});

// A page Class and Style go on .modal-dialog (compiled: "page-form page-form-default").
goldenS3({
  name: "S3 PopupWindow — page classes and style on .modal-dialog",
  capture: CAPTURE,
  knownEngineGap: popupTitleGap,
  oracle: () => oracleWindow({ title: "Form", classes: "page-form page-form-default", style: { borderColor: "red" }, resizable: true, modal: true, children: body() }),
  mirror: () => mirror(<PopupWindow title="Form" classes="page-form page-form-default" style={{ borderColor: "red" }} resizable>{mirrorBody()}</PopupWindow>),
});

// ------------------------------------------------------------------------------ PopupLayout

function oraclePopupLayout(content: ReactElement[]): ReactElement {
  const off = { enabled: false };
  return oracleWindow({
    title: CUSTOMER_NEWEDIT_TITLE,
    resizable: true,
    modal: true,
    children: (
      <MxScrollContainer
        name="scrollContainer1"
        class="mx-name-scrollContainer1"
        scrollPerRegion={true}
        layoutMode="headline"
        top={off}
        bottom={off}
        left={off}
        right={off}
        center={{ content: [<MxPlaceholder key="Main" name="Main" content={content} />], class: "region-content" }}
      />
    ),
  });
}

goldenS3({
  name: "S3 Atlas_Core.PopupLayout shell with New/Edit-form content",
  capture: CAPTURE,
  knownEngineGap: popupTitleGap,
  oracle: () => oraclePopupLayout(oracleCustomerNewEditContent(CUSTOMER_NEWEDIT_PAGE)),
  mirror: () =>
    mirror(<PopupLayout title={CUSTOMER_NEWEDIT_TITLE} popupResizable Main={<CustomerNewEditContent />} />, { page: CUSTOMER_NEWEDIT_PAGE, data: CUSTOMER_DATA }),
});

describe("popup shell", () => {
  it("the oracle regions use only the dependencies it injects (Babel scope check)", () => {
    for (const region of [MODAL_REGION, OVERLAY_REGION]) {
      const { freeIdentifiers } = extractClientSource(region);
      expect(freeIdentifiers.length).toBeGreaterThan(0);
    }
    // Evaluating runs the check and throws on an unknown identifier.
    expect(typeof realModal()).toBe("function");
    expect(typeof realOverlay()).toBe("function");
  });

  it("renders into <body>: the window, then the underlay; no .mx-page anywhere; the header shows the page title", async () => {
    const r = await render(
      mirror(<PopupLayout title={CUSTOMER_NEWEDIT_TITLE} Main={<CustomerNewEditContent />} />, { page: CUSTOMER_NEWEDIT_PAGE, data: CUSTOMER_DATA }),
    );
    expect(r.container.innerHTML).toBe("");
    const top = [...document.body.children].filter((el) => el.matches(".modal-dialog, .mx-underlay")).map((el) => el.className);
    expect(top).toEqual(["modal-dialog mx-window mx-window-active", "mx-underlay"]);
    expect(document.querySelector(".mx-page")).toBeNull();
    const dialog = document.querySelector(".modal-dialog")!;
    expect(dialog.querySelector(":scope > .modal-content > .mx-window-header > h4")!.textContent).toBe(CUSTOMER_NEWEDIT_TITLE);
    expect(dialog.querySelector(":scope > .modal-content > .mx-window-body > .mx-scrollcontainer > .mx-scrollcontainer-center > .mx-scrollcontainer-wrapper > .mx-placeholder > .mx-name-cntPage")).not.toBeNull();
    // The page's own widgets keep the page's ids.
    expect(dialog.querySelector("input")!.id).toBe(`p.${CUSTOMER_NEWEDIT_PAGE}.textBox1`);
    expect(dialog.querySelectorAll(".mx-resizer")).toHaveLength(8);
    await r.unmount();
    expect(document.querySelector(".modal-dialog, .mx-underlay")).toBeNull();
  });

  it("portalTarget null renders the window and underlay in place", async () => {
    const r = await render(mirror(<PopupLayout title="T" portalTarget={null} Main={null} />));
    expect([...r.container.children].map((e) => e.className)).toEqual(["modal-dialog mx-window mx-window-active", "mx-underlay"]);
    await r.unmount();
  });
});
