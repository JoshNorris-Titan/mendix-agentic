// @vitest-environment node
/**
 * S5 — `diff`'s comparisons (src/app/diff-core.ts): exact pixels, computed styles by widget name.
 */
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { diffPixels, diffStyles, formatStyleChange, widgetOf } from "../../../src/app/diff-core.ts";
import type { StyleDump } from "../../../src/app/shot-core.ts";

function png(width: number, height: number, paint?: (x: number, y: number) => [number, number, number] | undefined): Buffer {
  const img = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const [r, g, b] = paint?.(x, y) ?? [255, 255, 255];
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(img);
}

function dump(elements: StyleDump["elements"]): StyleDump {
  return { schema: 1, page: "Sample.X", role: "SampleRole", width: 10, height: 10, url: "/", viewport: [10, 10], document: [10, 10], count: Object.keys(elements).length, properties: [], elements };
}

describe("diffPixels — exact", () => {
  it("identical images → 0; no diff image", () => {
    const d = diffPixels(png(20, 10), png(20, 10));
    expect(d).toMatchObject({ changed: 0, total: 200, sizeChanged: false, diffPng: null });
  });

  it("one pixel off by one colour unit counts (threshold 0, anti-aliasing included)", () => {
    const d = diffPixels(png(20, 10), png(20, 10, (x, y) => (x === 3 && y === 4 ? [254, 255, 255] : undefined)));
    expect(d.changed).toBe(1);
    expect(d.diffPng).not.toBeNull();
  });

  it("a size change counts every pixel of the larger canvas the smaller does not cover", () => {
    const d = diffPixels(png(20, 10), png(20, 12));
    expect(d).toMatchObject({ sizeChanged: true, before: [20, 10], after: [20, 12], total: 240 });
    expect(d.changed).toBe(40);
  });
});

describe("diffStyles — by widget name", () => {
  const before = dump({
    cardA: { tag: "div", box: [0, 0, 100, 50], style: { "padding-top": "12px", color: "rgb(0, 0, 0)" } },
    "textBox1 › label.control-label": { tag: "label", box: [0, 0, 50, 20], style: { "font-weight": "600" } },
    "cardA::before": { tag: "::before", box: null, style: { content: '"x"' } },
    gone: { tag: "span", box: [0, 0, 1, 1], style: {} },
  });
  const after = dump({
    cardA: { tag: "div", box: [0, 0, 100, 52], style: { "padding-top": "13px", color: "rgb(0, 0, 0)" } },
    "textBox1 › label.control-label": { tag: "label", box: [0, 0, 50, 20], style: { "font-weight": "400" } },
    "cardA::before": { tag: "::before", box: null, style: { content: '"x"' } },
    added: { tag: "p", box: [0, 0, 1, 1], style: {} },
  });

  it("reports which widget, which property, before → after; elements on one side only", () => {
    const changes = diffStyles(before, after);
    expect(changes).toEqual([
      { widget: "cardA", key: "cardA", property: "box", before: "0,0 100×50", after: "0,0 100×52" },
      { widget: "cardA", key: "cardA", property: "padding-top", before: "12px", after: "13px" },
      { widget: "textBox1", key: "textBox1 › label.control-label", property: "font-weight", before: "600", after: "400" },
      { widget: "gone", key: "gone", property: "(element)", before: "<span>", after: null },
      { widget: "added", key: "added", property: "(element)", before: null, after: "<p>" },
    ]);
    expect(formatStyleChange(changes[2]!)).toBe("textBox1 › label.control-label  font-weight  600 → 400");
  });

  it("identical dumps → no change", () => {
    expect(diffStyles(before, before)).toEqual([]);
  });

  it("widgetOf: the name before the path or the pseudo-element", () => {
    expect(widgetOf("cntPage")).toBe("cntPage");
    expect(widgetOf("textBox1 › input.form-control")).toBe("textBox1");
    expect(widgetOf("cardA::after")).toBe("cardA");
    expect(widgetOf("txtWeek#2 › span")).toBe("txtWeek#2");
    expect(widgetOf("(runtime) › div.mx-underlay")).toBe("(runtime)");
  });
});
