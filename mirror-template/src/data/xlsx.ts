/**
 * A ONE-SHEET .xlsx WRITER — the mirror's stand-in for the Java action `Main.JA_Xlsx_FromText`
 * (PROPOSED, Gate 2 of "export the reports to Excel", 2026-09-29). The Java action cannot run here
 * (DIVERGENCES: Java actions), so this is the SPECIFICATION it is written to at Gate 3, rule for
 * rule, and it produces the same file so Josh can open one in Excel before anything is ported.
 *
 * THE CONTRACT (identical in the Java):
 *   input   SheetName  — trimmed; the characters Excel refuses ([ ] : * ? / \) become spaces;
 *                        cut to 31 characters; "Sheet1" when nothing is left.
 *           Content    — the sheet as text: rows separated by "\n" ("\r" ignored), cells by "\t".
 *                        The microflow that builds it replaces tabs and line breaks inside a value
 *                        with spaces, so a value can never split a row or a cell.
 *   row 1   is the header: bold, frozen while scrolling, and carries Excel's filter buttons.
 *   a cell  ""                         → left empty
 *           -12 / 7.5 (plain decimal)  → a NUMBER, so the sheet can sum it
 *           2026-09-05 (yyyy-MM-dd)    → a DATE, shown m/d/yyyy, so the sheet can sort by it
 *           starting with '            → TEXT, the ' dropped (Excel's own convention; how a value
 *                                        that merely looks like a number is kept as written)
 *           anything else              → TEXT
 *   widths  each column fits its longest value, between 8 and 60 characters.
 *
 * The file is a plain ZIP of six XML parts, stored uncompressed — the smallest thing Excel,
 * LibreOffice and Numbers all open without a repair prompt. No library: the Java uses
 * java.util.zip, which the app already relies on in `Main.ZipFileDocuments`.
 */

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Cell = { kind: "empty" } | { kind: "number"; value: string } | { kind: "date"; serial: number } | { kind: "text"; value: string };

const NUMBER = /^-?\d+(\.\d+)?$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function sheetNameFor(raw: string): string {
  const cleaned = raw.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31).trim();
  return cleaned === "" ? "Sheet1" : cleaned;
}

function classify(raw: string): Cell {
  if (raw === "") return { kind: "empty" };
  if (raw.startsWith("'")) return { kind: "text", value: raw.slice(1) };
  if (NUMBER.test(raw)) return { kind: "number", value: raw };
  const d = DATE.exec(raw);
  if (d) {
    const utc = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]));
    // Not a real day (2026-02-30 would roll over to March): keep it as the text it is, as the Java does.
    if (new Date(utc).toISOString().slice(0, 10) !== raw) return { kind: "text", value: raw };
    // Excel's day 0 is 1899-12-30 (it keeps Lotus's phantom 1900-02-29).
    return { kind: "date", serial: Math.round((utc - Date.UTC(1899, 11, 30)) / 86_400_000) };
  }
  return { kind: "text", value: raw };
}

function escapeXml(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex -- stripping the control characters XML 1.0 forbids is the point
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function columnName(index: number): string {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    name = String.fromCharCode(65 + r) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/** The sheet as rows of cells — exported so a test can check the parse without unzipping. */
export function parseContent(content: string): string[][] {
  const lines = content.replace(/\r/g, "").split("\n");
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines.map((line) => line.split("\t"));
}

function sheetXml(rows: string[][]): string {
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const widths = Array.from({ length: width }, (_, c) =>
    Math.min(60, Math.max(8, ...rows.map((r) => {
      const cell = classify(r[c] ?? "");
      return cell.kind === "text" ? cell.value.length : cell.kind === "number" ? cell.value.length : cell.kind === "date" ? 10 : 0;
    })) + 2),
  );
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  out.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');
  if (width > 0) out.push(`<dimension ref="A1:${columnName(width - 1)}${rows.length}"/>`);
  out.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
  if (width > 0) out.push(`<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`);
  out.push("<sheetData>");
  rows.forEach((row, r) => {
    const header = r === 0;
    const cells = row.map((raw, c) => {
      const ref = `${columnName(c)}${r + 1}`;
      const cell = header ? (raw === "" ? { kind: "empty" as const } : { kind: "text" as const, value: raw.startsWith("'") ? raw.slice(1) : raw }) : classify(raw);
      const style = header ? ' s="1"' : cell.kind === "date" ? ' s="2"' : "";
      switch (cell.kind) {
        case "empty":
          return header ? `<c r="${ref}"${style}/>` : "";
        case "number":
          return `<c r="${ref}"${style}><v>${cell.value}</v></c>`;
        case "date":
          return `<c r="${ref}"${style}><v>${cell.serial}</v></c>`;
        case "text":
          return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.value)}</t></is></c>`;
      }
    });
    out.push(`<row r="${r + 1}">${cells.join("")}</row>`);
  });
  out.push("</sheetData>");
  if (width > 0 && rows.length > 0) out.push(`<autoFilter ref="A1:${columnName(width - 1)}${rows.length}"/>`);
  out.push("</worksheet>");
  return out.join("");
}

function parts(sheetName: string, rows: string[][]): [string, string][] {
  const name = escapeXml(sheetNameFor(sheetName));
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const filterRange = width > 0 && rows.length > 0 ? `'${name.replace(/'/g, "''")}'!$A$1:$${columnName(width - 1)}$${rows.length}` : "";
  return [
    [
      "[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    ],
    [
      "_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ],
    [
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets>${filterRange ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${filterRange}</definedName></definedNames>` : ""}</workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    ],
    [
      "xl/styles.xml",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    ],
    ["xl/worksheets/sheet1.xml", sheetXml(rows)],
  ];
}

// ------------------------------------------------------------------ a stored (uncompressed) ZIP

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zipStored(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [path, text] of files) {
    const name = enc.encode(path);
    const data = enc.encode(text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, 0, true); // stored
    local.setUint16(12, 0x21, true); // 1980-01-01, a fixed stamp keeps the bytes deterministic
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true);
    dir.setUint16(6, 20, true);
    dir.setUint16(14, 0x21, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, data.length, true);
    dir.setUint32(24, data.length, true);
    dir.setUint16(28, name.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const dirSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, dirSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of all) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** The whole file: `Content` (see THE CONTRACT above) as a one-sheet workbook. */
export function xlsxFromText(sheetName: string, content: string): Uint8Array {
  return zipStored(parts(sheetName, parseContent(content)));
}
