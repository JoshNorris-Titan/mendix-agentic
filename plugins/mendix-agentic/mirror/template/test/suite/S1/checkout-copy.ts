/**
 * S1's view of the ONE temporary-copy helper, src/app/checkout-copy.ts (its guards live there and
 * only there). The copy carries only what the stylesheet pipeline reads (THEME_COPY_PATHS), unless
 * `widgets` asks for everything the dev server reads — needed when a dev server runs on the copy,
 * because Vite's dependency scan crawls every page in ui/, and S0's spike imports from
 * deployment/web/widgets.
 */
import { copyCheckout as copy, MIRROR_COPY_PATHS, THEME_COPY_PATHS } from "../../../src/app/checkout-copy.ts";

export { configFor, deleteInCopy, mtimeMs, readInCopy, realConfig, removeCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";

/** Copies the real checkout's pipeline inputs into `<tmpdir>/mirror-s1-<label>-XXXXXX`; returns its path. */
export function copyCheckout(label: string, options: { widgets?: boolean } = {}): string {
  return copy(`s1-${label}`, { paths: options.widgets ? MIRROR_COPY_PATHS : THEME_COPY_PATHS });
}
