/**
 * S0 spikes 3–5: the real DataView (hooks), TextBox (big.js) and Badge.mjs (deployment path)
 * render outside the Mendix client with stub props. Golden-comparing them is S2's/S3's job;
 * their DOM is snapshotted under ./snapshots/ for those segments to start from.
 */
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import Badge from "@checkout/deployment/web/widgets/com/mendix/widget/custom/badge/Badge.mjs";
import { loadConfig } from "../../../src/config.ts";
import { literal } from "mendix/filters/builders";
import { DataView as MxDataView } from "mendix/widgets/web/DataView";
import { FormGroup as MxFormGroup } from "mendix/widgets/web/FormGroup";
import { Text as MxText } from "mendix/widgets/web/Text";
import { TextBox as MxTextBox } from "mendix/widgets/web/TextBox";
import { describe, expect, it } from "vitest";
import { NBSP, render, serialize } from "../../golden/harness.ts";
import * as S from "../../golden/stubs.ts";
import { notHere } from "../support/not-here.ts";

async function snapshot(name: string, container: HTMLElement) {
  await expect(`${container.innerHTML}\n`).toMatchFileSnapshot(`./snapshots/${name}.html`);
  await expect(`${serialize(container)}\n`).toMatchFileSnapshot(`./snapshots/${name}.normalized.txt`);
}

describe("spike: DataView (hooks)", () => {
  it("renders body and footer; useRef/useCallback/useLegacyResize run on the shared React", async () => {
    const r = await render(
      <MxDataView
        {...S.dataViewProps()}
        class="mx-name-dataView1 form-vertical"
        tabIndex={0}
        body={[<MxText key="t" class="mx-name-text1" renderMode="span" caption={S.text("Body")} />]}
        footer={[<MxText key="f" class="mx-name-text2" renderMode="span" caption={S.text("Footer")} />]}
      />,
    );
    const dv = r.container.firstElementChild!;
    expect([...dv.classList]).toEqual(["mx-dataview", "mx-name-dataView1", "form-vertical"]);
    expect(dv.getAttribute("data-focusindex")).toBe("0");
    expect(dv.querySelector(":scope > .mx-dataview-content > .mx-text")!.textContent).toBe("Body");
    expect(dv.querySelector(":scope > .mx-dataview-controls > .mx-text")!.textContent).toBe("Footer");
    expect(dv.querySelector(".mx-dataview-message")).toBeNull();
    await snapshot("DataView.footer", r.container);
    await r.unmount();
  });

  it("renders the empty message only when the object is unavailable", async () => {
    const r = await render(
      <MxDataView
        {...S.dataViewProps({ emptyMessage: S.text("No object"), object: { status: "unavailable", value: undefined } })}
        class="mx-name-dataView2"
        body={[]}
      />,
    );
    expect(r.container.querySelector(".mx-dataview-message > div > p")!.textContent).toBe("No object");
    expect(r.container.querySelector(".mx-dataview-controls")).toBeNull();
    await snapshot("DataView.empty-message", r.container);
    await r.unmount();
  });
});

describe("spike: TextBox (big.js)", () => {
  it("the Mendix client's big.js is the same module instance as the mirror's (dedupe works)", () => {
    // mendix/filters/builders does `value instanceof Big` from its own `import Big from "big.js"`.
    expect(literal(S.big("12.5")).valueType).toBe("Numeric");
  });

  it("renders a decimal value formatted from a big.js value, inside a vertical FormGroup", async () => {
    const value = S.editable(S.big("12.5"), { formatter: S.numberFormatter({ decimalPrecision: 2 }) });
    const r = await render(
      <MxFormGroup
        {...S.formGroupProps({ orientation: "vertical" })}
        class="mx-name-txtHours mx-textbox"
        caption={S.text("Hours")}
        labelFor="tb1"
        control={<MxTextBox {...S.textBoxProps(value, { id: "tb1", maxLength: 10 })} />}
      />,
    );
    const input = r.container.querySelector("input")!;
    expect(input.value).toBe("12.50");
    expect(input.className).toBe("form-control");
    expect(input.id).toBe("tb1");
    const group = r.container.firstElementChild!;
    expect([...group.classList].sort()).toEqual(["form-group", "mx-name-txtHours", "mx-textbox", "no-columns"]);
    expect(group.querySelector("label.control-label")!.getAttribute("for")).toBe("tb1");
    await snapshot("TextBox.vertical-decimal", r.container);
    await r.unmount();
  });

  it("read-only as text with no value renders U+00A0 in .form-control-static", async () => {
    const value = S.editable(undefined, { readOnly: true });
    const r = await render(<MxTextBox {...S.textBoxProps(value, { readOnlyStyle: "text" })} />);
    const text = r.container.querySelector(".form-control-static")!;
    expect(text.textContent).toBe(NBSP);
    await snapshot("TextBox.readonly-text-empty", r.container);
    await r.unmount();
  });

  it("an invalid value renders the validation alert", async () => {
    const value = S.editable("abc", { validation: "Invalid number" });
    const r = await render(<MxTextBox {...S.textBoxProps(value)} />);
    const alert = r.container.querySelector(".mx-validation-message")!;
    expect(alert.textContent).toBe("Invalid number");
    expect(alert.id).toBe("tb1-error");
    await snapshot("TextBox.invalid", r.container);
    await r.unmount();
  });
});

/**
 * Badge.mjs is the spike for "a widget from the build's own deployment path renders outside the client". Where the
 * app's build holds no Badge the resolver hands back the missing-widget stand-in (vite.config.ts →
 * missingCheckoutWidgets) and these two are NOT RUN; the next describe covers the widgets the build does ship.
 */
const BADGE_MISSING = (Badge as unknown as { __missingWidget?: string }).__missingWidget;

describe("spike: Badge.mjs (deployment path)", () => {
  it("renders span.widget-badge with the value and classes", async (ctx) => {
    if (BADGE_MISSING) notHere(ctx, `this app's build has no Badge (${BADGE_MISSING})`);
    const r = await render(<Badge type="badge" value={S.text("Draft")} class="mx-name-badge1 status-badge" />);
    const span = r.container.firstElementChild!;
    expect(span.localName).toBe("span");
    expect([...span.classList]).toEqual(["widget-badge", "badge", "mx-name-badge1", "status-badge"]);
    expect(span.textContent).toBe("Draft");
    expect(span.hasAttribute("role")).toBe(false);
    await snapshot("Badge.static", r.container);
    await r.unmount();
  });

  it("with an executable onClick it becomes clickable (role=button, tabindex)", async (ctx) => {
    if (BADGE_MISSING) notHere(ctx, `this app's build has no Badge (${BADGE_MISSING})`);
    const r = await render(<Badge type="label" value={S.text("3")} class="mx-name-badge2" onClick={S.action()} />);
    const span = r.container.firstElementChild!;
    expect(span.classList.contains("widget-badge-clickable")).toBe(true);
    expect(span.getAttribute("role")).toBe("button");
    expect(span.getAttribute("tabindex")).toBe("0");
    await snapshot("Badge.clickable", r.container);
    await r.unmount();
  });
});

describe("spike: every widget the build ships loads from its deployment path", () => {
  const widgetsDir = resolve(loadConfig().deploymentWeb, "widgets");
  const mjs: string[] = [];
  const walk = (dir: string, rel: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(resolve(dir, e.name), `${rel}${e.name}/`);
      else if (e.name.endsWith(".mjs")) mjs.push(`${rel}${e.name}`);
    }
  };
  if (existsSync(widgetsDir)) walk(widgetsDir, "");

  it("the build ships widgets (an empty list would make this vacuous)", (ctx) => {
    if (!mjs.length) notHere(ctx, `this app's build ships no pluggable widget code (${widgetsDir} ${existsSync(widgetsDir) ? "has no .mjs" : "does not exist"})`);
    expect(mjs.length).toBeGreaterThan(0);
  });

  for (const rel of mjs) {
    // The charts widgets' plotly bundle is several MB: transforming it alone took ~25 s under a full run.
    it(`${rel} imports with the Mendix client's React and exports its component`, { timeout: rel.includes("plotly") ? 120_000 : 20_000 }, async () => {
      const mod = (await import(/* @vite-ignore */ `@checkout/deployment/web/widgets/${rel}`)) as Record<string, unknown>;
      expect(typeof (mod.default ?? Object.values(mod)[0]), rel).toMatch(/function|object/);
    });
  }
});
