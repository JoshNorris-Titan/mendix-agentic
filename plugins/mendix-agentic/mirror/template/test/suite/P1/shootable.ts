/**
 * The pages P1's browser tests shoot, picked from THIS app by property: every page `shot` can take on its
 * own (the rule of ../S5/picks.ts → shootablePage: a mirrored content page whose sample-data entry
 * passes it no parameter), in registry order — and the first of them that shoots cleanly, since a page
 * `shot` refuses (an unresolved marker, a page error) has nothing to compare.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defaultRoleFor, heightFor } from "../../../src/app/matrix.ts";
import { hasSampleData, ShotFailure, type MirrorSession, type Shot, type ShotRequest } from "../../../src/app/shot-core.ts";
import type { MirrorConfig } from "../../../src/config.ts";
import { SAMPLE_DATA } from "../../../src/data/dataset.ts";
import { MIRRORED_PAGES, type MirroredPage } from "../../../src/pages/registry.ts";

/** How many pages a test tries before it is NOT RUN. */
export const TRIES = 6;

export function shootablePages(cfg: MirrorConfig): MirroredPage[] {
  const sample = JSON.parse(readFileSync(resolve(cfg.uiRoot, "fixtures", "data", "sample.json"), "utf8")) as { pages?: Record<string, { parameters?: Record<string, unknown> }> };
  return MIRRORED_PAGES.filter((p) => {
    if (p.kind !== "content" || !hasSampleData(p.name, cfg)) return false;
    const params = sample.pages?.[p.name]?.parameters;
    return !params || Object.keys(params).length === 0;
  });
}

/** A 1280-wide request for `page`, viewed as its default role. */
export function requestFor(page: MirroredPage): ShotRequest {
  const role = defaultRoleFor(page.name, SAMPLE_DATA);
  return { page, role, roles: [role], width: 1280, height: heightFor(1280) };
}

/** The first of the first TRIES shootable pages that shoots cleanly, with its shot; else why none did. */
export async function firstCleanShot(cfg: MirrorConfig, session: MirrorSession): Promise<{ request: ShotRequest; shot: Shot } | { none: string }> {
  const refused: string[] = [];
  for (const p of shootablePages(cfg).slice(0, TRIES)) {
    const request = requestFor(p);
    try {
      return { request, shot: await session.shoot(request) };
    } catch (e) {
      if (!(e instanceof ShotFailure)) throw e;
      refused.push(`${p.name}: ${e.kind}`);
    }
  }
  return { none: refused.length ? `no page shot can take on its own shoots cleanly (${refused.join("; ")})` : "this app has no mirrored content page with a sample-data entry that passes it no parameter" };
}
