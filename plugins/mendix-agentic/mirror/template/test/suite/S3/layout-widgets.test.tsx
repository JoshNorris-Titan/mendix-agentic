/**
 * S3 — the layout-owned widgets (ScrollContainer, Placeholder, LayoutGrid, PopupMenu, MenuBar) against the real widgets (the cases are in ./layout-widgets.cases.tsx; they need the app's
 * build, ../S4/build.ts).
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S3/layout-widgets.test.tsx.
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S3 layout widgets", () => import("./layout-widgets.cases.tsx"));
