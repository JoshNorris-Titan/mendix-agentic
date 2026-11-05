import { appendFileSync } from "node:fs";
import { it } from "vitest";
import { cfg, PAGES, portable, siblingReorder, widgetTemplateClass, dg2ColumnReorder, mirroredClassWrite, repointed, BADGE, fixture, sortedPage } from "./helpers.ts";

it("explore", () => {
  const out: unknown[][] = [];
  out.push(["PAGES", PAGES.length, "portable", PAGES.filter(portable).length, "sorted", PAGES.filter((p) => sortedPage(fixture(p))).length]);
  out.push(["not portable", PAGES.filter((p) => !portable(p)).join(", ")]);
  const s = siblingReorder();
  out.push(["sibling", s?.page, s?.parent, s?.names]);
  const t = widgetTemplateClass();
  out.push(["template", t?.page, t?.widget, t?.where, JSON.stringify(t?.before)]);
  const d = dg2ColumnReorder();
  out.push(["dg2", d?.page, d?.columns, d && sortedPage(d.fresh)]);
  const m = mirroredClassWrite();
  out.push(["mirrored", m?.page, m?.widget]);
  const r = repointed(BADGE, "badge");
  out.push(["repoint", r?.page, r?.widget]);
  throw new Error("EXPLORE " + out.map((l) => l.map(String).join(" | ")).join(" ;; "));
}, 300000);
