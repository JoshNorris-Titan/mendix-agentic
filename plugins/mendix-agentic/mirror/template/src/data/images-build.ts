/**
 * Builds the static-image table (src/data/images.ts) from the checkout's compiled images.
 * NODE ONLY (reads the file system). Regenerate after a Studio Pro build (F5) added an image:
 *
 *   node --import tsx src/data/images-build.ts            → writes fixtures/data/images.json
 *   node --import tsx src/data/images-build.ts --check    → exit 1 when the file is out of date
 *
 * Why it exists (M5 P3, the §3i "Image `imageObject` has no prop" gap): the model stores a static
 * image as a bare reference — `Main.Images.Titan_Consulting_logo` — and the FILE NAME is not in it.
 * The page compiler writes the URI, `img/Main$Images$Titan_Consulting_logo.svg`, so the extension
 * is only knowable from the build. This maps one to the other from the files the build produced,
 * which is exactly what the mirror's dev server serves (`/img/…` → `deployment/web/img`), so a
 * reference whose file is missing shows as a missing asset rather than a silently broken image.
 *
 * BUILD-STALE, like the gate table: it is the last F5's `deployment/web/img`.
 */
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, UI_ROOT } from "../config.ts";
import type { ImageTable } from "./images.ts";

export const IMAGES_FILE = resolve(UI_ROOT, "fixtures", "data", "images.json");

/** `Module$Collection$Name.ext` → the qualified image name `Module.Collection.Name`. */
export function qualifiedImageName(file: string): string | undefined {
  const dot = file.lastIndexOf(".");
  if (dot <= 0) return undefined;
  const parts = file.slice(0, dot).split("$");
  return parts.length === 3 && parts.every((p) => p.length > 0) ? parts.join(".") : undefined;
}

export function buildImageTable(checkout: string): ImageTable {
  const dir = join(checkout, "deployment", "web", "img");
  const images: Record<string, string> = {};
  const duplicates: string[] = [];
  for (const file of readdirSync(dir).sort()) {
    const name = qualifiedImageName(file);
    if (!name) continue; // apple-touch-icon.png and friends: not a model image
    if (images[name] !== undefined) duplicates.push(name);
    images[name] = `img/${file}`;
  }
  if (duplicates.length) throw new Error(`deployment/web/img has two files for ${duplicates.join(", ")}`);
  return {
    $comment:
      "Static images of the checkout's LAST BUILD (F5): the model's qualified image name → the URI the page " +
      "compiler emits, which is the file in deployment/web/img. Built by src/data/images-build.ts; the model " +
      "does not carry the file extension.",
    source: { dir: dir.replace(/\\/g, "/"), mtime: new Date(statSync(dir).mtimeMs).toISOString() },
    images,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const table = buildImageTable(loadConfig().checkout);
  const text = `${JSON.stringify(table, null, 2)}\n`;
  if (process.argv.includes("--check")) {
    const current = (await import("node:fs")).readFileSync(IMAGES_FILE, "utf8");
    if (current !== text) {
      console.error("fixtures/data/images.json is out of date — rebuild with: node --import tsx src/data/images-build.ts");
      process.exit(1);
    }
    console.log(`images: ${Object.keys(table.images).length} static images, up to date`);
  } else {
    writeFileSync(IMAGES_FILE, text);
    console.log(`wrote fixtures/data/images.json (${Object.keys(table.images).length} static images)`);
  }
}
