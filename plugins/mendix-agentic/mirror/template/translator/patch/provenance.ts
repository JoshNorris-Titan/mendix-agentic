/**
 * The fixtures' provenance, read from fixtures/SOURCE.md (written by `npm run generate`'s `source`
 * step) — the pre-build snapshot's table:
 *
 *   | HEAD | `63649273…` |
 *   | `App.mpr` mtime | 2026-09-11 20:56:36 (…) |
 *   | `theme-cache/web/theme.compiled.css` mtime | 2026-09-11 21:01:24 |
 *   | `deployment/web/pages/*.js` | 190 files, compiled 21:01:28–21:01:36; … |
 *
 * The compiled-pages row may give its own date (`compiled 2026-09-16 17:16:34–17:16:40`) for a
 * build that left that tree behind the stylesheet's; with no date the stylesheet's day is used.
 *
 * `pg_read_page` reads the live model, and Josh saved first, so the fixtures describe the model as
 * of that `.mpr` save; the compiled pages of THAT save are the build whose times are recorded. Times
 * are local, as SOURCE.md writes them. A line that does not parse is reported in `problems`, never
 * guessed. Erasable-only TypeScript, node: builtins only (the dev-server plugin imports it).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface FixtureProvenance {
  source: "fixtures/SOURCE.md";
  checkout?: string;
  head?: string;
  /** The model save the fixtures were pulled from (the `.mpr` mtime at the snapshot), as recorded. */
  mprMtime?: string;
  compiledCssMtime?: string;
  /** The build that was current at the pull: first and last compiled page times. */
  compiledPages?: { count: number; from: string; to: string };
  mendix?: string;
  problems: string[];
}

/** "2026-09-11 20:56:36" (local) → Date. */
export function localTime(s: string): Date {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(s);
  if (!m) throw new Error(`not a local time "YYYY-MM-DD hh:mm:ss": ${s}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
}

export function parseSourceMd(text: string): FixtureProvenance {
  const out: FixtureProvenance = { source: "fixtures/SOURCE.md", problems: [] };
  const row = (label: RegExp): string | undefined => {
    for (const line of text.split(/\r?\n/)) {
      const cells = line.split("|").map((c) => c.trim());
      if (cells.length >= 3 && label.test(cells[1]!)) return cells[2]!;
    }
    return undefined;
  };
  const checkout = row(/^Checkout$/);
  const co = checkout ? /`([^`]+)`/.exec(checkout)?.[1] : undefined;
  if (co) out.checkout = co;
  const head = row(/^HEAD$/);
  const h = head ? /`([0-9a-f]{40})`/.exec(head)?.[1] : undefined;
  if (h) out.head = h;
  else out.problems.push("no HEAD row");
  const mpr = row(/\.mpr` mtime$/);
  const mt = mpr ? /(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/.exec(mpr)?.[1] : undefined;
  if (mt) out.mprMtime = mt;
  else out.problems.push("no `.mpr` mtime row");
  const css = row(/theme\.compiled\.css` mtime$/);
  const ct = css ? /(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/.exec(css)?.[1] : undefined;
  if (ct) out.compiledCssMtime = ct;
  const pages = row(/deployment\/web\/pages/);
  // The row may carry its own date (`compiled 2026-09-16 17:16:34–17:16:40`). It has to be able to:
  // a build can refresh `model.mdp`, the stylesheet and `dist/pages/` while leaving
  // `deployment/web/pages/` — the tree the mirror reads — at an EARLIER build's times, and then the
  // stylesheet's day is the wrong day for the pages. Without a date the pages are taken to be of
  // the stylesheet's day, else the save's, as before.
  const pm = pages ? /(\d+) files, compiled (?:(\d{4}-\d\d-\d\d) )?(\d\d:\d\d:\d\d)[–-](\d\d:\d\d:\d\d)/.exec(pages) : null;
  const day = pm?.[2] ?? (ct ?? mt)?.slice(0, 10);
  if (pm && day) out.compiledPages = { count: Number(pm[1]), from: `${day} ${pm[3]}`, to: `${day} ${pm[4]}` };
  else out.problems.push("no compiled-pages row (`N files, compiled [YYYY-MM-DD ]hh:mm:ss–hh:mm:ss`)");
  const mendix = row(/^Mendix$/);
  if (mendix) out.mendix = mendix;
  return out;
}

export function readFixtureProvenance(uiRoot: string): FixtureProvenance {
  let text: string;
  try {
    text = readFileSync(resolve(uiRoot, "fixtures", "SOURCE.md"), "utf8");
  } catch (e) {
    return { source: "fixtures/SOURCE.md", problems: [`cannot read fixtures/SOURCE.md: ${(e as Error).message}`] };
  }
  return parseSourceMd(text);
}
