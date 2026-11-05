/**
 * S0 spike page, served by `vite dev` at /test/suite/S0/spike/index.html and driven by
 * ../dev-spike.browser.test.ts (Playwright, mirror dev server only).
 *
 * Renders the real Mendix widgets in a real browser through the same aliases/dedupe as Vitest,
 * and runs the golden comparisons (with their four negative controls) in Chromium. Results land
 * on `window.__suiteSpike` and, readable, in the page.
 *
 * The core widgets come from the Mendix install and always run. The three from the build's own
 * deployment path (Datagrid.mjs, Badge.mjs, Image.mjs) run when the app's build has them; for one it
 * lacks, the dev server hands back the missing-widget stand-in (vite.config.ts → missingCheckoutWidgets)
 * and the page lists it in `window.__suiteSpike.skipped` instead.
 */
import Badge from "@checkout/deployment/web/widgets/com/mendix/widget/custom/badge/Badge.mjs";
import Datagrid from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs";
import * as ImageModule from "@checkout/deployment/web/widgets/com/mendix/widget/web/image/Image.mjs";
import { literal } from "mendix/filters/builders";
import { Container as MxContainer } from "mendix/widgets/web/Container";
import { DataView as MxDataView } from "mendix/widgets/web/DataView";
import { Text as MxText } from "mendix/widgets/web/Text";
import { TextBox as MxTextBox } from "mendix/widgets/web/TextBox";
import { Component, type ReactElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Container } from "../../../../src/components/Container.tsx";
import { Text } from "../../../../src/components/Text.tsx";
import { compareDom, NBSP, runControls } from "../../../golden/compare.ts";
import * as S from "../../../golden/stubs.ts";
import { DATAGRID_ROWS, datagridProps } from "../datagridProps.ts";

export interface SpikeResult {
  ok: boolean;
  detail: string;
  error?: string;
}

declare global {
  interface Window {
    __suiteSpike?: { done: boolean; results: Record<string, SpikeResult>; skipped: Record<string, string> };
  }
}

const results: Record<string, SpikeResult> = {};
const skipped: Record<string, string> = {};
window.__suiteSpike = { done: false, results, skipped };

/** The build path of a deployment widget the app's build lacks, or undefined when it has it. */
const missing = (m: unknown): string | undefined => (m as { __missingWidget?: string } | undefined)?.__missingWidget;

class Boundary extends Component<{ onError: (e: Error) => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

const page = document.getElementById("spike")!;

function section(name: string): HTMLElement {
  const s = document.createElement("section");
  s.dataset.spike = name;
  const h = document.createElement("h3");
  h.textContent = name;
  s.appendChild(h);
  page.appendChild(s);
  return s;
}

async function mount(parent: HTMLElement, el: ReactElement): Promise<{ host: HTMLElement; error: () => Error | undefined }> {
  const host = document.createElement("div");
  parent.appendChild(host);
  let caught: Error | undefined;
  const root = createRoot(host, {
    onUncaughtError: (e) => (caught = e as Error),
    onRecoverableError: (e) => (caught = e as Error),
  });
  flushSync(() => root.render(<Boundary onError={(e) => (caught = e)}>{el}</Boundary>));
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  return { host, error: () => caught };
}

async function waitFor(check: () => boolean, ms = 5000): Promise<boolean> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return check();
}

async function spike(name: string, run: (s: HTMLElement) => Promise<SpikeResult>) {
  const s = section(name);
  try {
    results[name] = await run(s);
  } catch (e) {
    results[name] = { ok: false, detail: "threw", error: String((e as Error)?.stack ?? e) };
  }
  const p = document.createElement("pre");
  p.textContent = `${results[name]!.ok ? "OK" : "FAIL"} — ${results[name]!.detail}${results[name]!.error ? `\n${results[name]!.error}` : ""}`;
  s.appendChild(p);
}

async function goldenSpike(name: string, oracle: ReactElement, mirror: ReactElement) {
  await spike(`golden: ${name}`, async (s) => {
    const o = await mount(s, oracle);
    const m = await mount(s, mirror);
    const err = o.error() ?? m.error();
    if (err) return { ok: false, detail: "render error", error: String(err.stack ?? err) };
    const cmp = compareDom(o.host, m.host);
    const controls = runControls(o.host, m.host);
    const bitten = controls.filter((c) => c.failed).map((c) => c.id);
    const ok = cmp.equal && bitten.length === 4;
    return {
      ok,
      detail: `match=${cmp.equal} ${cmp.diffs.join("; ")} | controls failing: ${bitten.join(",")} (${controls.map((c) => `${c.id}: ${c.mutation}`).join(" / ")})`,
    };
  });
}

async function run() {
  // 1. Datagrid first — the plan's biggest risk.
  if (missing(Datagrid)) skipped["Datagrid.mjs"] = missing(Datagrid)!;
  else await spike("Datagrid.mjs", async (s) => {
    const { host, error } = await mount(s, <Datagrid {...datagridProps()} />);
    const rendered = await waitFor(() => host.querySelectorAll(".widget-datagrid-grid-body .td-text").length === 3);
    const err = error();
    if (err) return { ok: false, detail: "render error", error: String(err.stack ?? err) };
    const root = host.querySelector(":scope > .widget-datagrid");
    const cells = [...host.querySelectorAll(".widget-datagrid-grid-body .td-text")].map((c) => c.textContent).join(",");
    const expected = Object.values(DATAGRID_ROWS).join(",");
    return { ok: !!root && rendered && cells === expected, detail: `root=${!!root} cells=${cells}` };
  });

  // 2. Container, Text (non-empty and empty) — golden against the real widgets.
  await goldenSpike(
    "Container div",
    <MxContainer class="mx-name-cntPage sample-stack sample-page" renderMode="div" content={[]} />,
    <Container name="cntPage" class="sample-stack sample-page" />,
  );
  await goldenSpike(
    "Text non-empty",
    <MxText class="mx-name-label1 pageheader-title" renderMode="h2" caption={S.text("Active Sessions")} />,
    <Text name="label1" class="pageheader-title" renderMode="H2">
      Active Sessions
    </Text>,
  );
  await goldenSpike(
    "Text empty",
    <MxText class="mx-name-txtEmpty" renderMode="span" caption={S.text("")} />,
    <Text name="txtEmpty" />,
  );

  // 3. DataView — hooks.
  await spike("DataView", async (s) => {
    const { host, error } = await mount(
      s,
      <MxDataView
        {...S.dataViewProps()}
        class="mx-name-dataView1 form-vertical"
        body={[<MxText key="t" class="mx-name-text1" renderMode="span" caption={S.text("Body")} />]}
        footer={[<MxText key="f" class="mx-name-text2" renderMode="span" caption={S.text("Footer")} />]}
      />,
    );
    const err = error();
    if (err) return { ok: false, detail: "render error", error: String(err.stack ?? err) };
    const body = host.querySelector(".mx-dataview > .mx-dataview-content > .mx-text")?.textContent;
    const footer = host.querySelector(".mx-dataview > .mx-dataview-controls > .mx-text")?.textContent;
    return { ok: body === "Body" && footer === "Footer", detail: `body=${body} footer=${footer}` };
  });

  // 4. TextBox — big.js.
  await spike("TextBox", async (s) => {
    const numeric = literal(S.big("1")).valueType;
    const value = S.editable(S.big("12.5"), { formatter: S.numberFormatter({ decimalPrecision: 2 }) });
    const { host, error } = await mount(s, <MxTextBox {...S.textBoxProps(value)} />);
    const err = error();
    if (err) return { ok: false, detail: "render error", error: String(err.stack ?? err) };
    const input = host.querySelector("input.form-control") as HTMLInputElement | null;
    const empty = await mount(s, <MxTextBox {...S.textBoxProps(S.editable(undefined, { readOnly: true }), { readOnlyStyle: "text" })} />);
    const nbsp = empty.host.querySelector(".form-control-static")?.textContent === NBSP;
    return {
      ok: input?.value === "12.50" && numeric === "Numeric" && nbsp,
      detail: `value=${input?.value} bigjsShared=${numeric === "Numeric"} readOnlyEmptyIsNbsp=${nbsp}`,
    };
  });

  // 5. Badge.mjs — deployment path.
  if (missing(Badge)) skipped["Badge.mjs"] = missing(Badge)!;
  else await spike("Badge.mjs", async (s) => {
    const { host, error } = await mount(s, <Badge type="badge" value={S.text("Draft")} class="mx-name-badge1 status-badge" />);
    const err = error();
    if (err) return { ok: false, detail: "render error", error: String(err.stack ?? err) };
    const span = host.querySelector("span.widget-badge.badge.mx-name-badge1.status-badge");
    return { ok: span?.textContent === "Draft", detail: `span=${span?.outerHTML}` };
  });

  // 6. Image.mjs — deployment path.
  const MxImage = (ImageModule as unknown as { Image: (p: Record<string, unknown>) => ReactElement }).Image;
  if (missing(MxImage)) skipped["Image.mjs"] = missing(MxImage)!;
  else await spike("Image.mjs", async (s) => {
    const { host, error } = await mount(
      s,
      <MxImage
        datasource="icon"
        imageIcon={S.icon("mx-icon-lined mx-icon-home")}
        alternativeText={S.text("")}
        imageUrl={S.text("")}
        isBackgroundImage={false}
        onClickType="action"
        widthUnit="auto"
        width={100}
        heightUnit="auto"
        height={100}
        iconSize={20}
        responsive={true}
        displayAs="fullImage"
        minHeightUnit="none"
        minHeight={0}
        maxHeightUnit="none"
        maxHeight={0}
        class="mx-name-image1"
      />,
    );
    const err = error();
    if (err) return { ok: false, detail: "render error", error: String(err.stack ?? err) };
    const el = host.querySelector(".mx-name-image1");
    return { ok: el !== null && el.querySelector("span.mx-icon-home") !== null, detail: `el=${el?.outerHTML}` };
  });

  window.__suiteSpike!.done = true;
  document.documentElement.dataset.spikeDone = "true";
}

void run();
