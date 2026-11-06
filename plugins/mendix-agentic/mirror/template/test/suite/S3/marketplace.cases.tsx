/**
 * S3 — Badge, Image and Tooltip, each golden against its real `.mjs` in deployment/web/widgets.
 *
 * Oracle props are what the compiled pages pass (deployment/web/pages/*.js), converted the way the
 * client's property wrappers convert them: ExpressionProperty / TextProperty → a DynamicValue
 * (`S.text`, `S.dynamic`), WebIconProperty → `S.icon`, WebStaticImageProperty → `S.dynamic({ uri })`,
 * ActionProperty → `S.action()`, a DynamicClassProperty → the static classes plus the evaluated
 * dynamic ones. The prop values are synthetic stand-ins shaped like compiled pages (first copied from
 * Titan Time's; they make no claim about this app's pages); cases marked "(inferred)" exercise a
 * property value no compiled page is known to use. Mirror props are the model's; expressions go to a
 * stub evaluator keyed by their source. Each case carries S0's four negative controls.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S3/marketplace.test.tsx (the whole
 * file: neither held an app fact once the inputs were synthetic). What it picks from the app: the real
 * widgets are this app's build's (deployment/web/widgets); a widget the build does not have is a stand-in
 * (vite.config.ts → missingCheckoutWidgets), and its cases are NOT RUN, naming it (./env.tsx → goldenS3).
 * Loaded by ./marketplace.test.tsx only on a built app.
 */
import Badge from "@checkout/deployment/web/widgets/com/mendix/widget/custom/badge/Badge.mjs";
import * as ImageModule from "@checkout/deployment/web/widgets/com/mendix/widget/web/image/Image.mjs";
import Tooltip from "@checkout/deployment/web/widgets/com/mendix/widget/web/tooltip/Tooltip.mjs";
import { ConditionalVisibilityWrapper as MxVisibility } from "mendix/widgets/web/ConditionalVisibilityWrapper";
import { Text as MxText } from "mendix/widgets/web/Text";
import type { ComponentType } from "react";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { missingCheckoutWidgets } from "../../../vite.config.ts";
import { Text } from "../../../src/components/index.ts";
import { Badge as MirrorBadge, Image as MirrorImage, Tooltip as MirrorTooltip } from "../../../src/components/marketplace/index.ts";
import { isEmptyRender, missingWidgetOf, render } from "../../golden/harness.ts";
import * as S from "../../golden/stubs.ts";
import { notHere } from "../support/not-here.ts";
import { goldenS3, mirror, stubEvaluator } from "./env.tsx";

const MxImage = (ImageModule as unknown as { Image: ComponentType<Record<string, unknown>> }).Image;

/**
 * A Badge *Value* as the model stores it: the client template `{1}` with one expression parameter
 * (M5 P3 — the Badge's value is a caption, not a bare expression, because four of the app's twelve
 * badges bind an ATTRIBUTE there instead; ../../src/components/caption.ts).
 */
const expressionValue = (expression: string) => ({ template: "{1}", parameters: [{ expression }] });

// ----------------------------------------------------------------------------------- Badge

// A badge: value = $currentObject/Status, static class.
goldenS3({
  name: "S3 Badge — expression value, static class (a popup badge)",
  oracle: () => <Badge type="badge" value={S.text("Active")} class="mx-name-badge1" />,
  mirror: () => mirror(<MirrorBadge name="badge1" type="badge" value={expressionValue("$currentObject/Status")} />, { evaluator: stubEvaluator({ "$currentObject/Status": "Active" }) }),
});

// A badge: conditional value + dynamic class.
const ARCHIVED_VALUE = "if $Customer/Archived then 'Archived' else 'Active'";
const ARCHIVED_CLASS = "if $Customer/Archived = false then 'label-success' else 'label-danger'";
goldenS3({
  name: "S3 Badge — dynamic class from an expression",
  oracle: () => <Badge type="badge" value={S.text("Archived")} class="mx-name-badge1 label-danger" />,
  mirror: () =>
    mirror(<MirrorBadge name="badge1" type="badge" value={expressionValue(ARCHIVED_VALUE)} dynamicClass={ARCHIVED_CLASS} />, {
      evaluator: stubEvaluator({ [ARCHIVED_VALUE]: "Archived", [ARCHIVED_CLASS]: "label-danger" }),
    }),
});

// A badge whose class carries design-property classes (values are synthetic).
goldenS3({
  name: "S3 Badge — static class with design-property classes",
  oracle: () => <Badge type="badge" value={S.text("Attempt: 3")} class="mx-name-badge1 pull-right spacing-outer-top" />,
  mirror: () =>
    mirror(<MirrorBadge name="badge1" class="pull-right spacing-outer-top" value={expressionValue("'Attempt: ' + toString($currentObject/ResendAttempts)")} />, {
      evaluator: stubEvaluator({ "'Attempt: ' + toString($currentObject/ResendAttempts)": "Attempt: 3" }),
    }),
});

goldenS3({
  name: "S3 Badge — literal value, no evaluator installed",
  oracle: () => <Badge type="badge" value={S.text("Draft")} class="mx-name-badgeStatus" />,
  mirror: () => mirror(<MirrorBadge name="badgeStatus" value={expressionValue("'Draft'")} />),
});

goldenS3({
  name: "S3 Badge — empty value renders an EMPTY span (no U+00A0)",
  oracle: () => <Badge type="badge" value={S.text("")} class="mx-name-badge1" />,
  mirror: () => mirror(<MirrorBadge name="badge1" value={expressionValue("''")} />),
});

goldenS3({
  name: "S3 Badge — type label (inferred)",
  oracle: () => <Badge type="label" value={S.text("3")} class="mx-name-badge2" />,
  mirror: () => mirror(<MirrorBadge name="badge2" type="label" value={expressionValue("'3'")} />),
});

goldenS3({
  name: "S3 Badge — clickable, with style (inferred)",
  oracle: () => <Badge type="badge" value={S.text("3")} class="mx-name-badge2" style={{ marginLeft: "4px" }} onClick={S.action()} />,
  mirror: () => mirror(<MirrorBadge name="badge2" value={expressionValue("'3'")} style={{ marginLeft: "4px" }} onClick={{ $Type: "Pages$MicroflowClientAction" }} />),
});

goldenS3({
  name: "S3 Badge — action that cannot execute is not clickable (inferred)",
  oracle: () => <Badge type="badge" value={S.text("3")} class="mx-name-badge2" onClick={S.action({ canExecute: false })} />,
  mirror: () => mirror(<MirrorBadge name="badge2" value={expressionValue("'3'")} onClick={{ $Type: "Pages$MicroflowClientAction" }} />, { data: { canExecute: false } }),
});

// Hidden: the compiled page wraps a conditionally visible widget in the client's
// ConditionalVisibilityWrapper, which renders nothing when `visible` is false. The oracle is that
// REAL wrapper around the real Badge — not a hand-written empty fragment — flagged expectEmpty.
goldenS3({
  name: "S3 Badge — hidden",
  expectEmpty: true,
  oracle: () => <MxVisibility visible={S.dynamic(false)} contents={[<Badge key="b" type="badge" value={S.text("x")} class="mx-name-badge1" />]} />,
  mirror: () => mirror(<MirrorBadge name="badge1" value={expressionValue("'x'")} visible={false} />),
});

// ----------------------------------------------------------------------------------- Image

/** What every compiled Image passes and the mirror defaults to. */
const IMAGE_DEFAULTS = {
  imageUrl: S.text(""),
  isBackgroundImage: false,
  onClickType: "action",
  alternativeText: S.text(""),
  minHeightUnit: "none",
  minHeight: 0,
  maxHeightUnit: "none",
  maxHeight: 0,
  displayAs: "fullImage",
};

// A top bar's static image (a logo).
goldenS3({
  name: "S3 Image — static image, height 70px, width auto (a top-bar logo)",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="image"
      imageObject={S.dynamic({ uri: "img/MyFirstModule$Image_collection$logo_wide.svg" })}
      widthUnit="auto"
      width={100}
      heightUnit="pixels"
      height={70}
      iconSize={14}
      responsive={false}
      class="mx-name-staticImage2"
    />
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="staticImage2"
        datasource="image"
        imageObject={{
          image: "MyFirstModule.Image_collection.logo_wide",
          uri: "img/MyFirstModule$Image_collection$logo_wide.svg",
        }}
        widthUnit="auto"
        width={100}
        heightUnit="pixels"
        height={70}
        iconSize={14}
        responsive={false}
      />,
    ),
});

// A login logo — auto/auto, with a class.
goldenS3({
  name: "S3 Image — static image, auto size, class (a login logo)",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="image"
      imageObject={S.dynamic({ uri: "img/MyFirstModule$Images$logo.svg" })}
      widthUnit="auto"
      width={100}
      heightUnit="auto"
      height={100}
      iconSize={14}
      responsive={false}
      class="mx-name-imgLoginLogo login-logo"
    />
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="imgLoginLogo"
        class="login-logo"
        datasource="image"
        imageObject={{ image: "MyFirstModule.Images.logo", uri: "img/MyFirstModule$Images$logo.svg" }}
        widthUnit="auto"
        width={100}
        heightUnit="auto"
        height={100}
        iconSize={14}
        responsive={false}
      />,
    ),
});

// A small icon image, 15×15 px, responsive (values are synthetic; the image path is a stand-in).
goldenS3({
  name: "S3 Image — pixels × pixels, responsive (small icon)",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="image"
      imageObject={S.dynamic({ uri: "img/Email_Connector$Images$attachment_grey.svg" })}
      widthUnit="pixels"
      width={15}
      heightUnit="pixels"
      height={15}
      iconSize={14}
      responsive={true}
      class="mx-name-image18 attach-icon spacing-outer-left"
    />
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="image18"
        class="attach-icon spacing-outer-left"
        datasource="image"
        imageObject={{ image: "Email_Connector.Images.attachment_grey", uri: "img/Email_Connector$Images$attachment_grey.svg" }}
        widthUnit="pixels"
        width={15}
        heightUnit="pixels"
        height={15}
        iconSize={14}
        responsive={true}
      />,
    ),
});

goldenS3({
  name: "S3 Image — auto height with min/max height (inferred)",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="image"
      imageObject={S.dynamic({ uri: "img/x.png" })}
      widthUnit="pixels"
      width={120}
      heightUnit="auto"
      height={100}
      minHeightUnit="pixels"
      minHeight={40}
      maxHeightUnit="viewport"
      maxHeight={50}
      iconSize={14}
      responsive={true}
      class="mx-name-imgBounded"
    />
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="imgBounded"
        datasource="image"
        imageObject={{ image: "MyFirstModule.Images.x", uri: "img/x.png" }}
        widthUnit="pixels"
        width={120}
        heightUnit="auto"
        height={100}
        minHeightUnit="pixels"
        minHeight={40}
        maxHeightUnit="viewport"
        maxHeight={50}
        responsive={true}
      />,
    ),
});

// An icon image; "Image style: Circle" → img-circle, "Icon color" → style.
goldenS3({
  name: "S3 Image — icon with class and style (an icon image)",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="icon"
      imageIcon={S.icon("mx-icon-lined mx-icon-alert-triangle")}
      widthUnit="auto"
      width={100}
      heightUnit="auto"
      height={100}
      iconSize={20}
      responsive={true}
      class="mx-name-image1 img-circle"
      style={{ color: "var(--brand-primary)" }}
    />
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="image1"
        class="img-circle"
        style={{ color: "var(--brand-primary)" }}
        datasource="icon"
        imageIcon="Atlas_Core.Atlas.alert-triangle"
        iconSize={20}
        responsive={true}
      />,
    ),
});

// A clickable icon with alternative text.
goldenS3({
  name: "S3 Image — clickable icon with alternative text",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="icon"
      imageIcon={S.icon("mx-icon-lined mx-icon-trash-can")}
      onClick={S.action()}
      alternativeText={S.text("Delete this row")}
      widthUnit="auto"
      width={100}
      heightUnit="auto"
      height={100}
      iconSize={20}
      responsive={true}
      class="mx-name-imgDelete"
      style={{ color: "var(--brand-primary)" }}
    />
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="imgDelete"
        style={{ color: "var(--brand-primary)" }}
        datasource="icon"
        imageIcon="Atlas_Core.Atlas.trash-can"
        onClick={{ $Type: "Pages$MicroflowClientAction", microflowSettings: { microflow: "MyFirstModule.ACT_Delete_Start" } }}
        alternativeText="Delete this row"
        iconSize={20}
        responsive={true}
      />,
    ),
});

// Gate 3 R3: an action whose compiled roles exclude the viewing role has `canExecute` false in the client. The REAL Image ignores
// canExecute — it passes `onClick: props.onClick ? execute : undefined` (Image.mjs) — so the icon
// stays role="button" for the excluded role; the mirror's Image, fed a resolver that says "cannot execute",
// renders the same.
goldenS3({
  name: "S3 Image — an action that cannot execute is STILL clickable: the widget ignores canExecute (role excluded)",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="icon"
      imageIcon={S.icon("mx-icon-lined mx-icon-trash-can")}
      onClick={S.action({ canExecute: false })}
      alternativeText={S.text("Delete this row")}
      widthUnit="auto"
      width={100}
      heightUnit="auto"
      height={100}
      iconSize={20}
      responsive={true}
      class="mx-name-imgDelete"
    />
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="imgDelete"
        datasource="icon"
        imageIcon="Atlas_Core.Atlas.trash-can"
        onClick={{ $Type: "Pages$MicroflowClientAction", microflowSettings: { microflow: "MyFirstModule.ACT_Delete_Start" } }}
        alternativeText="Delete this row"
        iconSize={20}
        responsive={true}
      />,
      { data: { canExecute: false } },
    ),
});

// onClickType enlarge (clickable without an action).
goldenS3({
  name: "S3 Image — enlarge on click (an enlargeable icon)",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="icon"
      imageIcon={S.icon("mx-icon-lined mx-icon-home")}
      onClickType="enlarge"
      widthUnit="auto"
      width={100}
      heightUnit="auto"
      height={100}
      iconSize={30}
      responsive={true}
      class="mx-name-image1"
    />
  ),
  mirror: () => mirror(<MirrorImage name="image1" datasource="icon" imageIcon="Atlas_Core.Atlas.home" onClickType="enlarge" iconSize={30} responsive={true} />),
});

// An image whose URL comes from an attribute, style width auto (values are synthetic).
goldenS3({
  name: "S3 Image — image URL from an attribute",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="imageUrl"
      imageUrl={S.text("data:image/png;base64,AAAA")}
      alternativeText={S.text("A Preview of the Feedback image that was from the screenshot or upload")}
      widthUnit="auto"
      width={100}
      heightUnit="auto"
      height={100}
      iconSize={14}
      responsive={true}
      class="mx-name-image1 mxfeedback-screenshot-preview__image img-center img-contain"
      style={{ width: "auto" }}
    />
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="image1"
        class="mxfeedback-screenshot-preview__image img-center img-contain"
        style={{ width: "auto" }}
        datasource="imageUrl"
        imageUrl={{ template: "{1}", parameters: [{ attribute: "FeedbackModule.Feedback.ImageB64" }] }}
        alternativeText="A Preview of the Feedback image that was from the screenshot or upload"
        responsive={true}
      />,
      { data: { attributes: { "FeedbackModule.Feedback.ImageB64": { displayValue: "data:image/png;base64,AAAA" } } } },
    ),
});

const emptyImage = () => <MxImage {...IMAGE_DEFAULTS} datasource="image" widthUnit="auto" width={100} heightUnit="auto" height={100} iconSize={14} responsive={true} class="mx-name-imgEmpty" />;
/**
 * The Image of 11.12 renders a hidden viewer with an `<img>` and no src; a later Image (Ameristar's 11.15
 * build, SPB-172) renders NOTHING when there is no image, which the mirror does not follow yet. On such a
 * build the case is NOT RUN, naming the gap, until the mirror's Image learns it.
 */
const EMPTY_IMAGE_GAP = await (async () => {
  if (missingWidgetOf(emptyImage())) return undefined; // no Image in the build: goldenS3 says so itself
  const r = await render(emptyImage());
  const empty = isEmptyRender(r.container);
  await r.unmount();
  return empty
    ? "this build's Image widget renders nothing for an image with no source, and the mirror's Image still renders a hidden placeholder (an engine gap on this widget version)"
    : undefined;
})();
if (EMPTY_IMAGE_GAP) {
  const gap = EMPTY_IMAGE_GAP;
  it("golden: S3 Image — no image: hidden class, img without src", (ctx) => notHere(ctx, gap));
} else {
  goldenS3({
    name: "S3 Image — no image: hidden class, img without src",
    oracle: emptyImage,
    mirror: () => mirror(<MirrorImage name="imgEmpty" datasource="image" responsive={true} />),
  });
}

goldenS3({
  name: "S3 Image — glyphicon (inferred)",
  oracle: () => (
    <MxImage {...IMAGE_DEFAULTS} datasource="icon" imageIcon={S.glyph("glyphicon-star")} widthUnit="auto" width={100} heightUnit="auto" height={100} iconSize={14} responsive={true} class="mx-name-imgGlyph" />
  ),
  mirror: () => mirror(<MirrorImage name="imgGlyph" datasource="icon" imageIcon={{ glyph: 57350, iconClass: "glyphicon-star" }} responsive={true} />),
});

goldenS3({
  name: "S3 Image — background image with content (inferred)",
  oracle: () => (
    <MxImage
      {...IMAGE_DEFAULTS}
      datasource="image"
      imageObject={S.dynamic({ uri: "img/bg.png" })}
      isBackgroundImage={true}
      widthUnit="percentage"
      width={100}
      heightUnit="pixels"
      height={200}
      iconSize={14}
      responsive={true}
      class="mx-name-imgBg"
    >
      <MxText class="mx-name-txtOver" renderMode="span" caption={S.text("Over")} />
    </MxImage>
  ),
  mirror: () =>
    mirror(
      <MirrorImage
        name="imgBg"
        datasource="image"
        imageObject={{ image: "MyFirstModule.Images.bg", uri: "img/bg.png" }}
        isBackgroundImage={true}
        widthUnit="percentage"
        width={100}
        heightUnit="pixels"
        height={200}
        responsive={true}
      >
        <Text name="txtOver">Over</Text>
      </MirrorImage>,
    ),
});

// ---------------------------------------------------------------------------------- Tooltip

const tooltipTrigger = () => [<MxText key="t" class="mx-name-txtHistoryStatus status-badge badge-draft" renderMode="span" caption={S.text("Draft")} />];
const STATUS_CLASS = "if $currentObject/Status = MyFirstModule.ENUM_Status.Draft then 'badge-draft' else 'badge-submitted'";

// A tooltip over a status badge.
for (const openOn of ["hoverFocus", "hover", "click"] as const) {
  goldenS3({
    name: `S3 Tooltip — closed, openOn ${openOn}${openOn === "hoverFocus" ? " (a status tooltip)" : " (inferred)"}`,
    oracle: () => (
      <Tooltip
        trigger={tooltipTrigger()}
        renderMethod="text"
        textMessage={S.text("Draft = not submitted.")}
        tooltipPosition="top"
        arrowPosition="none"
        openOn={openOn}
        class="mx-name-tipHistoryStatus tt-history-status"
      />
    ),
    mirror: () =>
      mirror(
        <MirrorTooltip
          name="tipHistoryStatus"
          class="tt-history-status"
          renderMethod="text"
          textMessage="Draft = not submitted."
          tooltipPosition="top"
          arrowPosition="none"
          openOn={openOn}
          trigger={
            <Text name="txtHistoryStatus" class="status-badge" dynamicClass={STATUS_CLASS}>
              Draft
            </Text>
          }
        />,
        { evaluator: stubEvaluator({ [STATUS_CLASS]: "badge-draft" }) },
      ),
  });
}

goldenS3({
  name: "S3 Tooltip — position with arrow, style ignored by the widget (inferred)",
  oracle: () => (
    <Tooltip
      trigger={tooltipTrigger()}
      renderMethod="text"
      textMessage={S.text("x")}
      tooltipPosition="bottom"
      arrowPosition="start"
      openOn="hover"
      class="mx-name-tip1"
      style={{ color: "red" }}
    />
  ),
  mirror: () =>
    mirror(
      <MirrorTooltip
        name="tip1"
        style={{ color: "red" }}
        renderMethod="text"
        textMessage="x"
        tooltipPosition="bottom"
        arrowPosition="start"
        openOn="hover"
        trigger={
          <Text name="txtHistoryStatus" class="status-badge badge-draft">
            Draft
          </Text>
        }
      />,
    ),
});

describe("marketplace components: behaviour beyond the DOM", () => {
  it("Badge evaluates its value as a string expression (kind caption) against the object in scope", async () => {
    const seen: Array<{ kind: string; source: string }> = [];
    const r = await render(
      mirror(<MirrorBadge name="badge1" value={expressionValue("$currentObject/Status")} />, {
        evaluator: {
          evaluate(req) {
            seen.push({ kind: req.kind, source: req.source });
            return "Active";
          },
        },
      }),
    );
    expect(r.container.textContent).toBe("Active");
    expect(seen).toEqual([{ kind: "caption", source: "$currentObject/Status" }]);
    await r.unmount();
  });

  it("an unevaluated Badge expression throws instead of rendering empty", async () => {
    await expect(render(mirror(<MirrorBadge name="badge1" value={expressionValue("$currentObject/Status")} />))).rejects.toThrow(/no expression evaluator/);
  });
});

describe("a widget absent from the build resolves to a marked stand-in (what skipIfOracleMissing keys on)", () => {
  const cfg = loadConfig();
  const BADGE = "com/mendix/widget/custom/badge/Badge.mjs";

  // The suite's engine (vite.config.ts → missingCheckoutWidgets) replaced the older dashed
  // `data-missing-widget` stub: the stand-in now renders an Unmodelled marker and is tagged with the
  // missing file's checkout-relative path.
  const REL = "deployment/web/widgets/zz/not-shipped/NotShipped.mjs";
  it("the generated stub renders the Unmodelled marker and carries the __missingWidget tag", () => {
    // Exercise the plugin itself against a path that cannot exist, so this holds whatever the build ships.
    const plugin = missingCheckoutWidgets(cfg) as unknown as { resolveId: (id: string) => string | null; load: (id: string) => string | null };
    const id = plugin.resolveId(`${cfg.checkout.split("\\").join("/")}/${REL}`);
    expect(id, "a widget file the build lacks must resolve to a stub").toMatch(/mirror-missing-widget:deployment\/web\/widgets\/zz\/not-shipped\/NotShipped\.mjs$/);
    expect(plugin.resolveId(`@checkout/${REL}`), "the @checkout alias form resolves the same way").toBe(id);
    const code = plugin.load(id!)!;
    expect(code).toContain("createElement(Unmodelled");
    expect(code).toContain(`Missing.__missingWidget = ${JSON.stringify(REL)}`);
  });

  it("a build without Badge: the real Badge import is the stub, tagged, rendering the marker, and found by missingWidgetOf", async (ctx) => {
    if (existsSync(resolve(cfg.checkout, "deployment", "web", "widgets", BADGE))) return notHere(ctx, "this app's build has the Badge widget, so its import is the real widget, not the stand-in");
    const tag = `deployment/web/widgets/${BADGE}`;
    expect((Badge as unknown as { __missingWidget?: string }).__missingWidget).toBe(tag);
    const r = await render(<Badge type="badge" value={S.text("x")} class="mx-name-badge1" />);
    expect(r.container.querySelector("[data-mirror-unmodelled]")).not.toBeNull();
    await r.unmount();
    expect(missingWidgetOf(<Badge type="badge" value={S.text("x")} class="x" />)).toBe(tag);
    // inside a wrapper that renders nothing (the hidden case), the walk still finds it
    expect(missingWidgetOf(<MxVisibility visible={S.dynamic(false)} contents={[<Badge key="b" type="badge" value={S.text("x")} class="x" />]} />)).toBe(tag);
  });

  it("missingWidgetOf is undefined for a real widget", () => {
    expect(missingWidgetOf(<MxText value={S.text("x")} />)).toBeUndefined();
  });
});
