/**
 * The design-property definitions of a checkout — every module's `design-properties.json`
 * under `themesource/<module>/web/`.
 *
 * NODE ONLY. It lived in ./seed.ts until the page interpreter (src/pages/render.tsx) began running
 * `seed` in the BROWSER: a single `node:fs` import at the top of seed.ts puts Node's fs in the
 * browser module graph, which Vite cannot resolve. Nothing else about it changed, and
 * `translator/index.ts` still re-exports it, so every existing caller is unaffected.
 */
import { readdirSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { mergeDesignDefinitions, type DesignDefinitions } from "../src/components/designProperties.ts";

export function loadDesignDefinitions(checkout: string): DesignDefinitions {
  const dir = join(checkout, "themesource");
  const files: Record<string, unknown> = {};
  for (const m of readdirSync(dir)) {
    const f = join(dir, m, "web", "design-properties.json");
    if (existsSync(f)) files[f] = JSON.parse(readFileSync(f, "utf8"));
  }
  return mergeDesignDefinitions(files);
}
