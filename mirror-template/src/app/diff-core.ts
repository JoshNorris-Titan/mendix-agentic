/**
 * `diff` — compares a shot with its baseline: pixels (pixelmatch) and computed styles by widget
 * name. Pure functions over PNG bytes and style dumps (./shot-core.ts); NODE ONLY (pngjs).
 *
 * Pixels: exact. `threshold: 0` and anti-aliased pixels included, so ANY colour difference in any
 * pixel counts. When the two images differ in size, both are placed top-left on the larger canvas
 * (transparent padding), so every pixel of either counts.
 *
 * Styles: per element key (see ./collect-styles.browser.js), every recorded property whose computed
 * value differs, plus `box` (position and size) and `(element)` for an element present on one side
 * only. `widget` is the key's widget part — the name before the first " › " / "::".
 */
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { StyleDump } from "./shot-core.ts";

export interface PixelDiff {
  changed: number;
  total: number;
  before: [number, number];
  after: [number, number];
  sizeChanged: boolean;
  /** pixelmatch's diff image (changed pixels in red over a faded copy); null when nothing changed. */
  diffPng: Buffer | null;
}

function padTo(img: PNG, width: number, height: number): Buffer {
  if (img.width === width && img.height === height) return img.data;
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < img.height; y++) img.data.copy(out, y * width * 4, y * img.width * 4, (y + 1) * img.width * 4);
  return out;
}

/**
 * `diff` always compares exactly (the defaults). `options` exists for callers that must tolerate
 * rasterization noise on purpose — test/S5's shell check, where the same page is painted inside an
 * iframe — and say so.
 */
export function diffPixels(beforePng: Buffer, afterPng: Buffer, options: { threshold?: number; includeAA?: boolean } = {}): PixelDiff {
  const a = PNG.sync.read(beforePng);
  const b = PNG.sync.read(afterPng);
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const out = new PNG({ width, height });
  const changed = pixelmatch(padTo(a, width, height), padTo(b, width, height), out.data, width, height, {
    threshold: options.threshold ?? 0,
    includeAA: options.includeAA ?? true,
  });
  return {
    changed,
    total: width * height,
    before: [a.width, a.height],
    after: [b.width, b.height],
    sizeChanged: a.width !== b.width || a.height !== b.height,
    diffPng: changed > 0 ? PNG.sync.write(out) : null,
  };
}

export interface StyleChange {
  /** The widget name (or "(runtime)"). */
  widget: string;
  /** The full element key. */
  key: string;
  /** A computed property, "box", "@class" or "(element)". */
  property: string;
  before: string | null;
  after: string | null;
}

export function widgetOf(key: string): string {
  const head = key.split(" › ")[0]!;
  const i = head.indexOf("::");
  return i >= 0 ? head.slice(0, i) : head;
}

const boxText = (b: [number, number, number, number] | null) => (b ? `${b[0]},${b[1]} ${b[2]}×${b[3]}` : "none");

export function diffStyles(before: StyleDump, after: StyleDump): StyleChange[] {
  const out: StyleChange[] = [];
  const keys = [...new Set([...Object.keys(before.elements), ...Object.keys(after.elements)])];
  for (const key of keys) {
    const a = before.elements[key];
    const b = after.elements[key];
    const widget = widgetOf(key);
    if (!a || !b) {
      out.push({ widget, key, property: "(element)", before: a ? `<${a.tag}>` : null, after: b ? `<${b.tag}>` : null });
      continue;
    }
    if (boxText(a.box) !== boxText(b.box)) out.push({ widget, key, property: "box", before: boxText(a.box), after: boxText(b.box) });
    const props = [...new Set([...Object.keys(a.style), ...Object.keys(b.style)])];
    for (const p of props) {
      const va = a.style[p] ?? null;
      const vb = b.style[p] ?? null;
      if (va !== vb) out.push({ widget, key, property: p, before: va, after: vb });
    }
  }
  return out;
}

/** "widget › key-rest  property  before → after", one line per change. */
export function formatStyleChange(c: StyleChange): string {
  const where = c.key === c.widget ? c.widget : c.key;
  return `${where}  ${c.property}  ${c.before ?? "∅"} → ${c.after ?? "∅"}`;
}
