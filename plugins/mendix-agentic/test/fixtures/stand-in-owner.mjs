// In a copy of the suite, lib/connection-owner.mjs answers from the file named in MX_TEST_OWNERS, a word a line (own, other,
// unknown), the last one again and again; without that variable it is the real one.
import fs from "node:fs";
import path from "node:path";
export function standInOwner(lib) {
  fs.renameSync(path.join(lib, "connection-owner.mjs"), path.join(lib, "connection-owner-real.mjs"));
  fs.writeFileSync(path.join(lib, "connection-owner.mjs"), `import fs from "node:fs";
import { whoServes as real } from "./connection-owner-real.mjs";
export { BY_HAND } from "./connection-owner-real.mjs";
export function whoServes(...a) {
  const f = process.env.MX_TEST_OWNERS; if (!f) return real(...a);
  const [is, ...rest] = fs.readFileSync(f, "utf8").split(","); if (rest.length) fs.writeFileSync(f, rest.join(","));
  return is === "other" ? { is, pid: 9, text: "port 1 is served by another Studio Pro (pid 9)" } : is === "own" ? { is, pid: 1 } : { is, why: "a test" };
}
`);
}
