/**
 * `npm run stale -- [<Page>…] [--json]`
 *
 * The compiled pages (deployment/web/pages/<Page>.js, the last F5) vs the fixtures (the last pull):
 * widget names and classes per widget, the compiler's own additions excluded, and which side is
 * older. Nothing else is compared. The dev server runs the same check on start and the banner shows
 * it. Exit 0 in sync, 1 a difference, 2 cannot check (a page, or a widget whose design properties do
 * not resolve). Honours MIRROR_CHECKOUT. Details: translator/patch/stale.ts.
 */
import { runStale } from "../translator/patch/cli.ts";

process.exitCode = await runStale(process.argv.slice(2));
