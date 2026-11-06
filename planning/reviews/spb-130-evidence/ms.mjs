import fs from "node:fs";
const raw = fs.readFileSync(process.env.LOCALAPPDATA + "/spb-box/throwaway.model-token", "utf8").trim().split(/\s+/);
const token = raw[raw.length - 1];
export async function req(method, p, body) {
  const r = await fetch("http://127.0.0.1:8797" + p, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(`${method} ${p} ${r.status} ${t.slice(0, 800)}`);
  try { return JSON.parse(t); } catch { return t; }
}
export function find(n, pred, out = []) { if (Array.isArray(n)) n.forEach((x) => find(x, pred, out)); else if (n && typeof n === "object") { if (pred(n)) out.push(n); for (const v of Object.values(n)) find(v, pred, out); } return out; }
export async function pageUnit(mod, name) {
  const pages = await req("GET", "/model/units?documentType=Pages$Page");
  const p = pages.find((x) => x.$ModuleName === mod && x.name === name);
  return { id: p.$ID, unit: await req("GET", `/model/unit/by-id/${p.$ID}`) };
}
