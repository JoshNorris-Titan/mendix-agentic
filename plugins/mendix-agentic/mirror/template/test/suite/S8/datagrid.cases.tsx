/**
 * S8 golden — a Data grid 2 picked from this app against the REAL Datagrid.mjs fed its compiled props
 * (header filters inside its columns are the real filter widgets on the oracle side), its data source
 * bound to synthetic objects (one, then none) — ./list-golden.tsx says how it is picked. Suite test
 * (SPB-172): split from Titan Time's and WebCoQuote's test/S8/datagrid.test.tsx. Loaded by
 * ./datagrid.test.tsx on a built app only.
 */
import { expect } from "vitest";
import { listWidgetGoldens } from "./list-golden.tsx";

listWidgetGoldens("Datagrid", "com.mendix.widget.web.datagrid.Datagrid", (mirror, name, count) => {
  const root = mirror.querySelector(".widget-datagrid")!;
  expect(root.classList.contains(`mx-name-${name}`)).toBe(true);
  expect(mirror.querySelectorAll('[role="columnheader"][data-column-id]').length).toBeGreaterThan(0);
  expect(mirror.querySelectorAll(".widget-datagrid-grid-body .tr")).toHaveLength(count);
});
