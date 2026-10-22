/**
 * The SIX pages a test renders synchronously, statically imported: M1's hand-built pair (Reports,
 * Customer_NewEdit — S5) and the four M3 pilots (S9), which are `seed`'s output verbatim.
 *
 * All six are MATERIALIZED pages (src/pages/materialized.ts) — they have a `.tsx` to import. Most
 * mirrored pages no longer do: since 2026-09-19 a page with no file is rendered from its model
 * JSON by ./render.tsx, and only ./pages.ts knows how to reach it. So this file cannot grow, and
 * nothing should try to make it: a test that wants any other page uses `loadPage`.
 *
 * THE SHELL DOES NOT IMPORT THIS FILE. The page document loads ONE page through the lazy registry
 * (./pages.ts), so no bundle ever pulls in every page. `MIRRORED_PAGES` and `findPage` live in
 * ./registry.ts (plain data, no React), and everything on the Node side already reads them there.
 */
import type { ReactNode } from "react";
import { AssignmentNewEditPage } from "./AssignmentNewEdit.tsx";
import { ConsultantDashboardPage } from "./ConsultantDashboard.tsx";
import { CustomerNewEditPage } from "./CustomerNewEdit.tsx";
import { ProjectManagerDashboardPage } from "./ProjectManagerDashboard.tsx";
import { ProjectOverviewPage } from "./ProjectOverview.tsx";
import { ReportsPage } from "./Reports.tsx";

export { MIRRORED_PAGES, findPage, pageDocumentPath, type MirroredPage, type PageKind } from "./registry.ts";
export { PAGE_LOADERS, loadPage, loadedPage, type PageComponent } from "./pages.ts";
export { ReportsPage, REPORTS } from "./Reports.tsx";
export { CustomerNewEditPage, CUSTOMER_NEWEDIT } from "./CustomerNewEdit.tsx";
export { AssignmentNewEditPage, ASSIGNMENT_NEWEDIT } from "./AssignmentNewEdit.tsx";
export { ProjectOverviewPage, PROJECT_OVERVIEW } from "./ProjectOverview.tsx";
export { ProjectManagerDashboardPage, PROJECTMANAGERDASHBOARD } from "./ProjectManagerDashboard.tsx";
export { ConsultantDashboardPage, CONSULTANTDASHBOARD } from "./ConsultantDashboard.tsx";

/** Qualified page name → component, for the six pages above only — ./pages.ts has every page. */
export const PAGE_COMPONENTS: Readonly<Record<string, () => ReactNode>> = {
  "Main.Reports": ReportsPage,
  "Main.Customer_NewEdit": CustomerNewEditPage,
  "Main.Assignment_NewEdit": AssignmentNewEditPage,
  "Main.Project_Overview": ProjectOverviewPage,
  "Main.ProjectManagerDashboard": ProjectManagerDashboardPage,
  "Main.ConsultantDashboard": ConsultantDashboardPage,
};
