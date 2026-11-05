/**
 * S6 — the TSX text itself: whatever seed prints, the parser reads back to the same IR, for the
 * strings that JSX treats specially (entities, quotes, line breaks, NBSP, leading/trailing spaces,
 * braces, backticks, `${`, backslashes, CR, control characters), numbers (negative, -0, fractions),
 * object keys that are not identifiers, captions as objects, and fragments. And the parser refuses
 * code: a page is data.
 */
import { describe, expect, it } from "vitest";
import { deepEqual, JsxElement, JsxExpression, JsxFragment, JsxText, parseModule, printModule, type PropValue } from "../../../translator/index.ts";

const NBSP = String.fromCharCode(0xa0);
const STRINGS = [
  "plain",
  "",
  " leading and trailing ",
  'a "quoted" word',
  "Tom & Jerry &amp; co",
  "line one\nline two",
  "crlf\r\nend",
  "tab\tinside",
  `nb${NBSP}sp`,
  "{braces} <angle>",
  "back`tick and ${template}",
  "back\\slash \\n not a newline",
  `control ${String.fromCharCode(1)} char`,
  "emoji 🙂 and ünïcödé",
  "if $currentObject/Status = Sample.ENUM_Status.Draft\nthen 'badge-draft'\nelse ''",
];

function roundTrip(root: JsxElement): JsxElement {
  const tsx = printModule({ root, kind: "subtree", componentName: "T", importBase: "../src", header: ["test"] });
  return parseModule(tsx).root;
}

describe("print → parse is exact", () => {
  for (const s of STRINGS) {
    it(`attribute string ${JSON.stringify(s)}`, () => {
      const el = new JsxElement("Text", [["name", "t"], ["class", s], ["raw", { k: s, list: [s] }]]);
      const back = roundTrip(el);
      expect(back.prop("class")).toBe(s);
      expect(back.prop("raw")).toEqual({ k: s, list: [s] });
    });

    it(`text child ${JSON.stringify(s)}`, () => {
      const el = new JsxElement("Text", [["name", "t"]], [new JsxText(s)]);
      const back = roundTrip(el);
      expect(back.children).toHaveLength(1);
      expect((back.children[0] as JsxText).value).toBe(s);
    });
  }

  it("numbers, booleans, null, nested objects with non-identifier keys", () => {
    const value: PropValue = { a: -1, b: -0, c: 0.1, d: 1e21, e: true, f: false, g: null, "ct:caption": { "$Type": "X" }, "with space": [1, [2, { x: "y" }]] };
    const back = roundTrip(new JsxElement("Container", [["name", "c"], ["raw", value]])).prop("raw");
    expect(deepEqual(back, value)).toBe(true);
    expect(Object.is((back as Record<string, number>).b, -0)).toBe(true);
  });

  it("a caption object as children, JSX-valued props and fragments", () => {
    const caption = { template: "Hours: {1}", parameters: [{ expression: "$currentObject/Hours", formattingInfo: { decimalPrecision: 2 } }] };
    const el = new JsxElement("DataView", [
      ["name", "dv"],
      ["footer", new JsxFragment([new JsxElement("ActionButton", [["name", "a"]], [new JsxText("OK")]), new JsxElement("ActionButton", [["name", "b"]])])],
    ], [new JsxElement("Text", [["name", "t"]], [new JsxExpression(caption)])]);
    const back = roundTrip(el);
    expect(deepEqual(back, el)).toBe(true);
  });

  it("object key order survives", () => {
    const back = roundTrip(new JsxElement("Container", [["name", "c"], ["raw", { z: 1, a: 2, m: 3 }]])).prop("raw");
    expect(Object.keys(back as object)).toEqual(["z", "a", "m"]);
  });
});

describe("the parser refuses code", () => {
  const wrap = (jsx: string, pre = "") => `${pre}\nexport function P() { return (${jsx}); }\n`;
  for (const [what, src] of [
    ["a call", wrap("<Container name={f()} />")],
    ["a spread prop", wrap("<Container {...x} />")],
    ["an unknown identifier", wrap("<Container name={nope} />")],
    ["a template substitution", wrap("<Container name={`a${1}`} />")],
    ["a member tag", wrap("<X.Y name=\"a\" />")],
    ["two JSX-returning exports", `${wrap("<A />")}\nexport function Q() { return (<B />); }`],
  ] as const) {
    it(what, () => expect(() => parseModule(src)).toThrow());
  }

  it("resolves a top-level literal constant (page={REPORTS})", () => {
    const m = parseModule(wrap("<MirrorRuntime page={REPORTS} />", 'export const REPORTS = "Sample.Reports";'));
    expect(m.root.prop("page")).toBe("Sample.Reports");
  });
});
