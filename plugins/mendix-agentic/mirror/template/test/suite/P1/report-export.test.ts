/**
 * The engine's one-sheet .xlsx writer (src/data/xlsx.ts), which stands in for an app's "spreadsheet
 * from text" Java action when an override exports a report: cell typing (numbers, yyyy-MM-dd dates, a
 * leading ' as text, empty as nothing), the header row and auto-filter, XML escaping, sheet-name
 * cleaning, and how the tab-separated text is split.
 *
 * Suite test (SPB-172): split from Titan Time's test/P1/report-export.test.ts, whose report exports
 * (its own flows, run against its sample data) stay in its own file. Nothing is picked from the app.
 */
import { describe, expect, it } from "vitest";
import { parseContent, sheetNameFor, xlsxFromText } from "../../../src/data/xlsx.ts";

/** The text of every part in a stored ZIP, by name. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const nameLen = view.getUint16(at + 26, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLen));
    out.set(name, new TextDecoder().decode(bytes.subarray(at + 30 + nameLen, at + 30 + nameLen + size)));
    at += 30 + nameLen + size;
  }
  return out;
}

describe("the .xlsx writer", () => {
  it("types cells: numbers, yyyy-MM-dd dates, a leading ' as text, empty as nothing", () => {
    const sheet = unzip(xlsxFromText("S", "A\tB\tC\tD\n7.5\t2026-09-05\t'007\t")).get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('<c r="A2"><v>7.5</v></c>');
    expect(sheet).toContain('<c r="B2" s="2"><v>46270</v></c>'); // 2026-09-05
    expect(sheet).toContain("<t xml:space=\"preserve\">007</t>");
    expect(sheet).not.toContain('r="D2"');
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr">');
    expect(sheet).toContain('<autoFilter ref="A1:D2"/>');
  });

  it("escapes XML and cleans a sheet name", () => {
    expect(unzip(xlsxFromText("x", "H\na & <b>")).get("xl/worksheets/sheet1.xml")).toContain("a &amp; &lt;b&gt;");
    expect(sheetNameFor(" Q3 [draft]: a/b ")).toBe("Q3  draft   a b");
    expect(sheetNameFor("")).toBe("Sheet1");
    expect(sheetNameFor("x".repeat(40))).toHaveLength(31);
  });

  it("ignores a trailing line break and \\r", () => {
    expect(parseContent("a\tb\r\nc\td\n")).toEqual([["a", "b"], ["c", "d"]]);
  });
});
