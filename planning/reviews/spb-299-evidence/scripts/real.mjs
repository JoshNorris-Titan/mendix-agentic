import { execFileSync as x } from "node:child_process"; import { pathToFileURL } from "node:url";
const { rewrittenOnly, keptParts } = await import(pathToFileURL(process.argv[2] + "/skills/autonomous/scripts/set-aside.mjs"));
for (const [v, c] of [["11.17.0", "e239720"], ["11.12.6", "38b179b"], ["11.17.0", "90ab812"]]) {
  const g = (...a) => x("git", ["-C", `C:/Users/josh52/Mendix/throwaway-${v}`, ...a], { encoding: "utf8" });
  const f = g("diff", "--name-only", `${c}~1`, c).split("\n").filter((l) => /source\//.test(l));
  const no = f.filter((p) => !rewrittenOnly(g("show", `${c}~1:${p}`), g("show", `${c}:${p}`)));
  console.log(v, c, f.length, "not judged as rewritten:", no);
  const all = g("ls-tree", "-r", "--name-only", c).split("\n").filter((p) => /source\/[^/]+\/actions\/[^/]+\.(js|java)$/.test(p));
  console.log(" action files", all.length, "without parts:", all.filter((p) => !keptParts(g("show", `${c}:${p}`))));
}
