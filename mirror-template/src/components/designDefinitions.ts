/**
 * The checkout's design-property definitions — every module's
 * `themesource/<module>/web/design-properties.json`, merged per widget type (./designProperties.ts).
 * Loaded through the `@checkout` alias at build time, so it follows `MIRROR_CHECKOUT` like every
 * other checkout read. Browser / Vitest only (Vite's `import.meta.glob`); Node code (the
 * translator) reads the same files with `node:fs` and calls `mergeDesignDefinitions` itself.
 */
import { mergeDesignDefinitions, type DesignDefinitions } from "./designProperties.ts";

const FILES = import.meta.glob<unknown>("@checkout/themesource/*/web/design-properties.json", { eager: true, import: "default" });

/** Widget type → its design properties, from the checkout. */
export const DESIGN_DEFINITIONS: DesignDefinitions = mergeDesignDefinitions(FILES);
