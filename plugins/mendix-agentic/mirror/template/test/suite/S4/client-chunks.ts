/**
 * The Mendix client's internal functions that the suite's oracles run, found BY NAME in whichever
 * Studio Pro version this app uses.
 *
 * The client ships them in hashed chunks whose file names (and so a test's `import … from
 * "mendix/BXLj1z4D"`) change with every release: 11.12.2's BXLj1z4D.js is 11.12.6's CCmg912R.js and
 * 11.15.0's Y4fuuKEb.js. What does not change is the chunk's own `export{getExpressionFunction as z,…}`
 * list, which keeps the client's real names. So each name is looked up in the export lists of the
 * package's top-level chunks; it must be exported by exactly one, which is then imported through the
 * same `mendix/…` alias the widgets' own imports resolve to (one module instance, one registry).
 *
 *   const { getExpressionFunction } = await clientExports(["getExpressionFunction"]);
 *
 * A name no chunk (or more than one) exports throws, naming the version: an oracle never runs
 * against a guess.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../../../src/config.ts";

const cfg = loadConfig();

interface ChunkExports {
  file: string;
  /** the client's own name → the chunk's export name */
  names: Map<string, string>;
}

let index: ChunkExports[] | undefined;

function chunkIndex(): ChunkExports[] {
  if (index) return index;
  index = [];
  for (const file of readdirSync(cfg.mendixPackage)) {
    if (!/^[A-Za-z0-9_-]{8}\.js$/.test(file)) continue;
    const src = readFileSync(resolve(cfg.mendixPackage, file), "utf8");
    const names = new Map<string, string>();
    for (const block of src.matchAll(/export\{([^}]*)\}/g)) {
      for (const entry of block[1]!.split(",")) {
        const m = /^\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(entry);
        if (m) names.set(m[1]!, m[2] ?? m[1]!);
      }
    }
    if (names.size) index.push({ file, names });
  }
  return index;
}

/** The chunk file that exports `name`, and the name it exports it under. */
export function clientChunkOf(name: string): { file: string; exported: string } {
  const hits = chunkIndex().filter((c) => c.names.has(name));
  if (hits.length !== 1) {
    throw new Error(
      `client-chunks: expected one chunk of ${cfg.mendixPackage} (Mendix ${cfg.mendixVersion}) to export ${name}, found ${hits.length}${hits.length ? ` (${hits.map((h) => h.file).join(", ")})` : ""}`,
    );
  }
  return { file: hits[0]!.file, exported: hits[0]!.names.get(name)! };
}

/** The client's own functions / constants named in `names`, imported from the chunks that export them. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the client's own functions come untyped from its chunks
export async function clientExports<N extends string>(names: readonly N[]): Promise<Record<N, any>> {
  const out = {} as Record<N, unknown>;
  const modules = new Map<string, Record<string, unknown>>();
  for (const name of names) {
    const { file, exported } = clientChunkOf(name);
    let mod = modules.get(file);
    if (!mod) {
      mod = (await import(/* @vite-ignore */ `mendix/${file}`)) as Record<string, unknown>;
      modules.set(file, mod);
    }
    if (!(exported in mod)) throw new Error(`client-chunks: mendix/${file} has no export ${exported} (${name})`);
    out[name] = mod[exported];
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
  return out as Record<N, any>;
}
