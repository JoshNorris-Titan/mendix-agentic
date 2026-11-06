/**
 * The cases of writable.test.tsx, which loads this file only when the app has a build. On the synthetic
 * app in ./sample.ts (a Boolean `Archived` on Sample.Customer from ./writable.domain.ts).
 */
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { CheckBox, DataView, RadioButtonGroup } from "../../../src/components/index.ts";
import type { Dataset } from "../../../src/data/dataset.ts";
import { MirrorRuntime } from "../../../src/data/MirrorRuntime.tsx";
import { findUnresolved } from "../../../src/data/unresolved.ts";
import { createWorld, installDocumentWorld, type MirrorWorld } from "../../../src/data/world.ts";
import { render, type Rendered } from "../../golden/harness.ts";
import { CONSULTANT, SAMPLE_DATASET, SAMPLE_PAGE, STATUS } from "./sample.ts";

const SAMPLE_DATA = SAMPLE_DATASET as unknown as Dataset;

/** A data view of the synthetic app renders whole components in jsdom; the suite runs many files at once. */
const PAGE_TIMEOUT = 30_000;

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
  installDocumentWorld(undefined);
  history.replaceState(null, "", "/");
  document.body.innerHTML = "";
});

const valueOf = (world: MirrorWorld, id: string, attribute: string, layer: "working" | "committed" = "working") => {
  const view = layer === "working" ? world.objects.working() : world.objects.committed();
  return view.value(view.require(id), attribute);
};
async function click(el: HTMLElement): Promise<void> {
  await act(async () => el.click());
}

describe("check boxes and radio buttons write a typed value at once", () => {
  it("a Boolean through a check box and a radio button; an enumeration through a radio button", async () => {
    expect(STATUS).toBe("Sample.ENUM_TimesheetStatus");
    const world = createWorld(SAMPLE_DATA);
    const dv = (entity: string, parameter: string) => ({ $Type: "Pages$DataViewSource", entityRef: { entity }, sourceVariable: { pageParameter: parameter } });
    installDocumentWorld(undefined);
    mounted = await render(
      <MirrorRuntime page={SAMPLE_PAGE} role={CONSULTANT} data={SAMPLE_DATA} world={world} parameters={{ Customer: "cust-zenith", Timesheet: "ts-marcus-0906" }}>
        <DataView name="dvCustomer" labelWidth={0} dataSource={dv("Sample.Customer", "Customer")}>
          <CheckBox name="cbArchived" attribute="Sample.Customer.Archived" />
          <RadioButtonGroup name="rbArchived" attribute="Sample.Customer.Archived" />
        </DataView>
        <DataView name="dvTimesheet" labelWidth={0} dataSource={dv("Sample.Timesheet", "Timesheet")}>
          <RadioButtonGroup name="rbStatus" attribute="Sample.Timesheet.Status" />
        </DataView>
      </MirrorRuntime>,
    );
    const box = () => document.querySelector<HTMLInputElement>(".mx-name-cbArchived input")!;
    const radio = (group: string, value: string) => document.querySelector<HTMLInputElement>(`.mx-name-${group} input[value="${value}"]`)!;
    expect(box().checked).toBe(false);
    await click(box());
    expect(valueOf(world, "cust-zenith", "Archived")).toBe(true);
    expect([box().checked, radio("rbArchived", "true").checked]).toEqual([true, true]);
    await click(radio("rbArchived", "false"));
    expect(valueOf(world, "cust-zenith", "Archived")).toBe(false);
    expect(box().checked).toBe(false);
    await click(radio("rbStatus", "Approved"));
    expect(valueOf(world, "ts-marcus-0906", "Status")).toBe("Approved");
    expect(valueOf(world, "ts-marcus-0906", "Status", "committed")).toBe("Draft");
    expect(findUnresolved(document)).toEqual([]);
  }, PAGE_TIMEOUT);
});
