/**
 * JSON text for the sidecar: like JSON.stringify(v, null, 2), but an object or array that fits in
 * `width` columns stays on one line — so a hole reads `"name": { "$tsx": "name" }`. Parses back to
 * the same value (key order included).
 */
export function stringifyCompact(value: unknown, width = 110): string {
  return print(value, 0, width) + String.fromCharCode(10);
}

function print(v: unknown, ind: number, width: number): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  const LF = String.fromCharCode(10);
  const pad = " ".repeat(ind);
  const inner = " ".repeat(ind + 2);
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    const items = v.map((x) => print(x, ind + 2, width));
    const inline = `[${items.join(", ")}]`;
    if (!inline.includes(LF) && ind + inline.length <= width) return inline;
    return "[" + LF + items.map((x) => inner + x).join("," + LF) + LF + pad + "]";
  }
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length === 0) return "{}";
  const items = entries.map(([k, x]) => `${JSON.stringify(k)}: ${print(x, ind + 2, width)}`);
  const inline = `{ ${items.join(", ")} }`;
  if (!inline.includes(LF) && ind + inline.length <= width) return inline;
  return "{" + LF + items.map((x) => inner + x).join("," + LF) + LF + pad + "}";
}
