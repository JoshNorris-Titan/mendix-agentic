// Unit JSON helpers with no settings to load (model.mjs loads the workspace's on import), so a proof script can use them.
import crypto from "node:crypto";

// Every command reads its write back and calls this: a write is only reported done when the model says what was
// written. Studio Pro can accept an operation and change something else, or nothing (seen in earlier reviews).
export function expect(what, got, want) {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`READ-BACK MISMATCH: ${what} is ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
}

// A unit or element read from the model, made ready to create again: every $ID new (references by $ID inside the
// copy are rewritten to match) and the read-only fields Studio Pro adds on reading taken out.
export function freshIds(json) {
  const map = new Map();
  const collect = (v) => { if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v === "object") { if (v.$ID) map.set(v.$ID, crypto.randomUUID()); Object.values(v).forEach(collect); } };
  collect(json);
  const rewrite = (v) => {
    if (Array.isArray(v)) return v.map(rewrite);
    if (v && typeof v === "object") {
      const o = {};
      for (const [k, x] of Object.entries(v)) if (!["$UnitID", "$BaseTypes", "$ModuleName", "$QualifiedName", "$ContainerID"].includes(k)) o[k] = rewrite(x);
      return o;
    }
    return typeof v === "string" && map.has(v) ? map.get(v) : v;
  };
  return rewrite(json);
}
