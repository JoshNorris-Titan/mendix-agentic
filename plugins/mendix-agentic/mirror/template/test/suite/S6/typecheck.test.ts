/**
 * S6 — seeded TSX typechecks against the library. It seeds EVERY corpus file of this app, and the
 * pages the suite ships (./shipped.ts), into out/seed/typecheck/ (gitignored) and runs tsc on them with
 * the project's compiler options — so a seeded page whose literal props do not fit a component's prop
 * types (a model value the library does not accept) fails here, not in a browser.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { seed } from "../../../translator/index.ts";
import { cfg, corpus, corpusPageName, defs, SHIPPED_FILES } from "./helpers.ts";

const files = [...SHIPPED_FILES, ...corpus.files];

describe("seeded TSX typechecks against the library", () => {
  it(`all ${files.length} files (${SHIPPED_FILES.length} shipped pages, ${corpus.files.length} of this app's corpus), seeded, pass tsc`, () => {
    const dir = resolve(cfg.uiRoot, "out", "seed", "typecheck");
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const names: string[] = [];
    files.forEach((f, i) => {
      const s = seed(f.json, { page: corpusPageName(f), importBase: "../../../src", source: f.path, designDefinitions: defs });
      const file = `f${String(i).padStart(2, "0")}.tsx`;
      writeFileSync(resolve(dir, file), s.tsx);
      names.push(file);
    });
    writeFileSync(
      resolve(dir, "tsconfig.json"),
      // The project's ambient module declarations (`@checkout/…`) come along; the seeded files are the roots.
      JSON.stringify({ extends: "../../../tsconfig.json", compilerOptions: { noEmit: true }, include: [...names, "../../../src/**/*.d.ts", "../../../test/**/*.d.ts"] }, null, 2),
    );
    const tsc = resolve(cfg.uiRoot, "node_modules", "typescript", "bin", "tsc");
    const r = spawnSync(process.execPath, [tsc, "-p", resolve(dir, "tsconfig.json")], { encoding: "utf8" });
    expect(r.stdout + r.stderr).toBe("");
    expect(r.status).toBe(0);
  }, 240_000);
});
