/** The lazy loaders of ../proposed.ts's pages — browser side, like ../pages.ts. Keep the two lists in step. */
import type { PageComponent } from "../pages.ts";

export const PROPOSED_LOADERS: Readonly<Record<string, () => Promise<PageComponent>>> = {};
