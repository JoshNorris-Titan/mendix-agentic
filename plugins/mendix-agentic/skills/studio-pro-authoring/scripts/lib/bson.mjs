// Read Mendix model units (.mxunit) from an MPR v2 checkout. They are BSON documents.
// Shared by read-unit.mjs and anon-access.mjs.
import { readdirSync } from "node:fs";
import { join } from "node:path";

// ---- BSON ---------------------------------------------------------------------------------
// Mendix stores a 16-byte binary as a .NET Guid: the first three groups are little-endian.
export function guid(b) {
  const h = [...b].map((x) => x.toString(16).padStart(2, "0"));
  const le = (a) => a.slice().reverse().join("");
  return [le(h.slice(0, 4)), le(h.slice(4, 6)), le(h.slice(6, 8)), h.slice(8, 10).join(""), h.slice(10).join("")].join("-");
}

export function decode(buf, i = 0, isArray = false) {
  const end = i + buf.readInt32LE(i);
  i += 4;
  const out = isArray ? [] : {};
  while (i < end - 1) {
    const t = buf[i++];
    const j = buf.indexOf(0, i);
    const key = buf.toString("utf8", i, j);
    i = j + 1;
    let v;
    switch (t) {
      case 1: v = buf.readDoubleLE(i); i += 8; break;
      case 2: { const l = buf.readInt32LE(i); v = buf.toString("utf8", i + 4, i + 4 + l - 1); i += 4 + l; break; }
      case 3: case 4: { const l = buf.readInt32LE(i); v = decode(buf, i, t === 4); i += l; break; }
      case 5: { const l = buf.readInt32LE(i); const b = buf.subarray(i + 5, i + 5 + l); v = l === 16 ? guid(b) : `<binary ${l} bytes>`; i += 5 + l; break; }
      case 8: v = buf[i] === 1; i += 1; break;
      case 9: v = new Date(Number(buf.readBigInt64LE(i))).toISOString(); i += 8; break;
      case 10: v = null; break;
      case 16: v = buf.readInt32LE(i); i += 4; break;
      case 18: v = Number(buf.readBigInt64LE(i)); i += 8; break;
      default: throw new Error(`unsupported BSON type ${t} at byte ${i}`);
    }
    if (isArray) out.push(v); else out[key] = v;
  }
  return out;
}

// Mendix lists start with a storage marker (1, 2 or 3); drop it. Drop $ID unless asked.
export function clean(v, keepIds) {
  if (Array.isArray(v)) {
    const items = typeof v[0] === "number" ? v.slice(1) : v;
    return items.map((x) => clean(x, keepIds));
  }
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (keepIds || k !== "$ID") o[k] = clean(x, keepIds);
    return o;
  }
  return v;
}

// Unit id -> container id, from the checkout's .mpr (SQLite, read-only). null if unreadable.
export async function containers(dir) {
  const mpr = readdirSync(dir).find((f) => f.toLowerCase().endsWith(".mpr"));
  if (!mpr) return null;
  process.removeAllListeners("warning"); // node:sqlite prints an experimental warning on Node 22
  try {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(dir, mpr), { readOnly: true });
    const map = new Map();
    for (const r of db.prepare("SELECT UnitID, ContainerID FROM Unit").all()) {
      map.set(guid(Buffer.from(r.UnitID)), r.ContainerID ? guid(Buffer.from(r.ContainerID)) : null);
    }
    db.close();
    return map;
  } catch (e) {
    console.error(`WARNING   could not read ${mpr} (${e.message}); module and folder names are unknown.`);
    return null;
  }
}
