/**
 * S0 spike 1 — the plan's biggest risk: the real Datagrid.mjs (loaded from the checkout's
 * deployment path) renders outside the Mendix client, fed a stub ListValue.
 *
 * Runs where the app's build has a Data grid 2 (deployment/web/widgets/…/datagrid/Datagrid.mjs);
 * elsewhere the resolver hands back the missing-widget stand-in (vite.config.ts →
 * missingCheckoutWidgets) and every case is NOT RUN. The DOM snapshot was recorded from Data grid 2
 * 3.11.2: it is compared only when the checkout's package is a version listed in SNAPSHOT_VERSIONS.
 */
import Datagrid from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs";
import { describe, expect, it, type TestContext } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { loadWidgetVersions } from "../../../translator/port/mpk.ts";
import { compareDom, render, serialize } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";
import { DATAGRID_ROWS, datagridProps } from "./datagridProps.ts";

const MISSING = (Datagrid as unknown as { __missingWidget?: string }).__missingWidget;
const VERSION = loadWidgetVersions(loadConfig().checkout)["com.mendix.widget.web.datagrid.Datagrid"];
/** The Data grid 2 versions ./snapshots/Datagrid.normalized.txt was recorded from. */
const SNAPSHOT_VERSIONS = ["3.11.2"];

function needsDatagrid(ctx: TestContext): void {
  if (MISSING) notHere(ctx, `this app's build has no Data grid 2 (${MISSING})`);
}

describe("spike: Datagrid.mjs renders outside the Mendix client", () => {
  it("renders without throwing; root .widget-datagrid present with the stub rows", async (ctx) => {
    needsDatagrid(ctx);
    const r = await render(<Datagrid {...datagridProps()} />);
    const root = r.container.firstElementChild!;
    expect(root.classList.contains("widget-datagrid")).toBe(true);
    expect(root.classList.contains("mx-name-dataGrid21")).toBe(true);
    expect(root.classList.contains("table-hover")).toBe(true);
    expect(r.container.querySelector(".widget-datagrid-grid[role=grid]")).not.toBeNull();
    const header = r.container.querySelector('[role="columnheader"][data-column-id="0"]')!;
    expect(header.textContent).toBe("User name");
    const cells = [...r.container.querySelectorAll(".widget-datagrid-grid-body .td-text")].map((c) => c.textContent);
    expect(cells).toEqual(Object.values(DATAGRID_ROWS));
    expect(r.container.querySelector(".paging-status")!.textContent).toBe("1 to 3 of 3");
    await r.unmount();
  });

  it("its DOM is the recorded snapshot", async (ctx) => {
    needsDatagrid(ctx);
    if (!VERSION || !SNAPSHOT_VERSIONS.includes(VERSION)) {
      notHere(ctx, `the snapshot was recorded from Data grid 2 ${SNAPSHOT_VERSIONS.join(" / ")}; this checkout's package is ${VERSION ?? "unreadable"}`);
    }
    const r = await render(<Datagrid {...datagridProps()} />);
    await expect(serialize(r.container)).toMatchFileSnapshot("./snapshots/Datagrid.normalized.txt");
    await r.unmount();
  });

  it("N4 evidence: two mounts differ only in the Datagrid@<n> instance counter", async (ctx) => {
    needsDatagrid(ctx);
    const a = await render(<Datagrid {...datagridProps()} />);
    const b = await render(<Datagrid {...datagridProps()} />);
    const idA = a.container.querySelector("[id*='Datagrid@']")!.id;
    const idB = b.container.querySelector("[id*='Datagrid@']")!.id;
    expect(idA).not.toBe(idB);
    expect(idA.replace(/@\d+/, "@N")).toBe(idB.replace(/@\d+/, "@N"));
    expect(compareDom(a.container, b.container).diffs).toEqual([]);
    await a.unmount();
    await b.unmount();
  });
});
