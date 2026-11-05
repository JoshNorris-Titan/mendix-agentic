/**
 * S6 — the `style` codec writes numbers the way React renders them (Gate 3 finding 5).
 *
 * A TSX `style={{ marginTop: 8 }}` renders as `margin-top: 8px` (React appends "px" to a number
 * unless the property is unitless or the number is 0), so the model must get `margin-top: 8px;` —
 * not `margin-top: 8;`, which is invalid CSS the mirror never showed. The unitless list is React's
 * own (react-dom 19.2.3, `unitlessNumbers`); the proof here is React itself: each style object is
 * rendered by react-dom into jsdom, and the declarations it produced must equal the ones
 * `serializeStyle` wrote, parsed by the same CSS parser.
 */
import { act } from "react";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { check, emit, parseStyle, seed, serializeStyle } from "../../../translator/index.ts";
import { ACCOUNT_OVERVIEW, corpusFile, defs } from "./helpers.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The declarations React writes for a style object, as jsdom's CSS parser reads them back. */
async function reactDeclarations(style: Record<string, string | number>): Promise<string> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement("div", { style })));
  const css = (host.firstElementChild as HTMLElement).style.cssText;
  await act(async () => root.unmount());
  host.remove();
  return css;
}

/** The declarations of a *Style* string, through the same parser. */
function parsedDeclarations(styleText: string): string {
  const el = document.createElement("div");
  el.setAttribute("style", styleText);
  return el.style.cssText;
}

describe("finding 5: numbers get React's units", () => {
  it("a length gets px; 0 and unitless properties do not; negatives and fractions keep their sign and digits", () => {
    expect(serializeStyle({ marginTop: 8 })).toBe("margin-top: 8px;");
    expect(serializeStyle({ marginLeft: -4, width: 12.5 })).toBe("margin-left: -4px; width: 12.5px;");
    expect(serializeStyle({ padding: 0 })).toBe("padding: 0;");
    expect(serializeStyle({ opacity: 0.5, zIndex: 3, lineHeight: 1.5, flexGrow: 1, fontWeight: 600, order: 2 })).toBe("opacity: 0.5; z-index: 3; line-height: 1.5; flex-grow: 1; font-weight: 600; order: 2;");
    expect(serializeStyle({ WebkitLineClamp: 2 })).toBe("-webkit-line-clamp: 2;");
    expect(serializeStyle({ "--sample-gap": 8 })).toBe("--sample-gap: 8;"); // a custom property: React passes it through as is
    expect(serializeStyle({ color: "red", marginTop: "8px" })).toBe("color: red; margin-top: 8px;"); // strings unchanged
  });

  it("the declarations are exactly the ones React renders for the same object (react-dom into jsdom)", async () => {
    const cases: Array<Record<string, string | number>> = [
      { marginTop: 8 },
      { marginTop: 8, paddingLeft: 0, width: 120, height: 33.5 },
      { opacity: 0.5, zIndex: 3, lineHeight: 1.5, flexGrow: 1, flexShrink: 0, order: 2, fontWeight: 700, columnCount: 3 },
      { top: -4, marginRight: 2, fontSize: 14, minWidth: 100 },
      { color: "red", backgroundColor: "#cef5d0", marginBottom: "1rem" },
    ];
    for (const style of cases) {
      const react = await reactDeclarations(style);
      expect(react.length, JSON.stringify(style)).toBeGreaterThan(0);
      expect(parsedDeclarations(serializeStyle(style)), JSON.stringify(style)).toBe(react);
    }
  });

  it("parse → serialize still round-trips a model style string; a serialized number parses back to its unit form", () => {
    for (const s of ["margin-top: 8px;", "color: red; margin-top: 8px;", "--sample-gap: 8; opacity: 0.5;", "background-image: url(\"a;b\"); width: calc(100% - 8px);"]) {
      expect(serializeStyle(parseStyle(s))).toBe(s);
    }
    expect(parseStyle(serializeStyle({ marginTop: 8 }))).toEqual({ marginTop: "8px" });
    expect(serializeStyle(parseStyle(serializeStyle({ marginTop: 8 })))).toBe("margin-top: 8px;");
  });

  it("a value that is not a string or a number (it has no CSS form) is refused", () => {
    expect(() => serializeStyle({ color: true })).toThrow(/style value of "color" must be a string or a number/);
    expect(() => serializeStyle({ color: null })).toThrow(/style value of "color" must be a string or a number/);
  });

  it("through emit: a TSX `style={{ marginTop: 8 }}` becomes the model's `margin-top: 8px;`", () => {
    const f = corpusFile(ACCOUNT_OVERVIEW.fixture);
    const s = seed(f.json, { page: ACCOUNT_OVERVIEW.page, designDefinitions: defs });
    expect(check(f.json, s, s.tsx, JSON.parse(JSON.stringify(s.sidecar))).ok).toBe(true);
    const edited = s.tsx.replace('name="label1"', 'name="label1" style={{ marginTop: 8 }}');
    expect(edited).not.toBe(s.tsx);
    const out = JSON.stringify(emit(edited, JSON.parse(JSON.stringify(s.sidecar))).json);
    expect(out).toContain('"style":"margin-top: 8px;"');
    expect(() => emit(s.tsx.replace('name="label1"', 'name="label1" style={{ color: true }}'), JSON.parse(JSON.stringify(s.sidecar)))).toThrow(/label1.*style value of "color"/);
  });
});
