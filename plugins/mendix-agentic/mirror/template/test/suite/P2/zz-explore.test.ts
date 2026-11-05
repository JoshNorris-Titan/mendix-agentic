import { it } from "vitest";
import { PAGES, portable, portablePages, siblingReorder, widgetTemplateClass, dg2ColumnReorder, mirroredClassWrite, repointed, BADGE, fixture, sortedPage } from "./helpers.ts";
it("explore", () => {
  console.log("PAGES", PAGES.length, "portable", PAGES.filter(portable).length, "sorted", PAGES.filter(p=>sortedPage(fixture(p))).length);
  console.log("not portable", PAGES.filter(p=>!portable(p)).join(", "));
  const s = siblingReorder(); console.log("sibling", s?.page, s?.parent, s?.names);
  const t = widgetTemplateClass(); console.log("template", t?.page, t?.widget, t?.where, JSON.stringify(t?.before));
  const d = dg2ColumnReorder(); console.log("dg2", d?.page, d?.columns, d && sortedPage(d.fresh));
  const m = mirroredClassWrite(); console.log("mirrored", m?.page, m?.widget);
  const r = repointed(BADGE, "badge"); console.log("repoint", r?.page, r?.widget);
}, 300000);
