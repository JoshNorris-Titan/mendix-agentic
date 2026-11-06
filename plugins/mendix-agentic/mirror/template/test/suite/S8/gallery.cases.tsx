/**
 * S8 golden — a Gallery picked from this app against the REAL Gallery.mjs fed its compiled props, its
 * data source bound to synthetic objects (one, then none) — ./list-golden.tsx says how it is picked.
 * Suite test (SPB-172): split from Titan Time's test/S8/gallery.test.tsx. Loaded by ./gallery.test.tsx
 * on a built app only.
 */
import { expect } from "vitest";
import { listWidgetGoldens } from "./list-golden.tsx";

listWidgetGoldens("Gallery", "com.mendix.widget.web.gallery.Gallery", (mirror, name, count) => {
  const g = mirror.querySelector(`.mx-name-${name}`)!;
  expect(g.classList.contains("widget-gallery")).toBe(true);
  expect(g.querySelectorAll(".widget-gallery-item")).toHaveLength(count);
});
