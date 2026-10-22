/**
 * `npm run reconcile -- [<Page>…] [--fresh <dir-or-file>] [--tsx <file>] [--strict] [--json]`
 *
 * Fresh model JSON (a newer pg_read_page pull, given as files; default fixtures/model/) vs the TSX,
 * with the fixture as the common ancestor: every difference is stale, ahead or unexplained (a widget
 * one side removed and the other changed is unexplained). Registry pages only. Details:
 * translator/patch/reconcile.ts.
 *
 *   PASS     exit 0   every page is in sync with its fixture
 *   PENDING  exit 0   the only outstanding things are `ahead` differences (a TSX edit the model
 *                     does not have yet) and stub-shape pages (a page whose new widgets are the
 *                     first of their type, so there is no proven shape to emit them from —
 *                     DIVERGENCES H1). Both are what a Gate 2 change looks like from the inside
 *   FAIL     exit 1   a page is `stale` or `unexplained`
 *   FAIL     exit 2   a page cannot be reconciled for any other reason, or usage
 *
 * **PENDING IS THE DEFAULT, AND THAT IS A CHANGE (2026-09-18, docs/mirror-simplification.md Tier
 * 2).** This command used to exit 1 on `ahead` and 2 on a stub page unless the caller passed
 * `--allow-ahead`, which only `verify` ever did — so a human running it on a clean tree mid-ticket
 * got FAIL for the normal in-progress state, and learned to ignore it. The flag is now on unless
 * `--strict` turns it off, and the verdict line says which it was. `--allow-ahead` is still
 * accepted, and is now what you get without asking for it.
 *
 * `--strict` restores the old behaviour: `ahead` is exit 1 and a stub page is exit 2. Use it when
 * you want "is this page identical to the model, yes or no" with no allowance for work in flight.
 * It wins over an explicit `--allow-ahead`, which it strips, so `--strict` always means strict.
 * `stale` and `unexplained` fail either way; nothing here can be silenced.
 */
import { runReconcile } from "../translator/patch/cli.ts";

const raw = process.argv.slice(2);
const strict = raw.includes("--strict");
// --strict wins over an explicit --allow-ahead, which it strips, so --strict always means strict.
const argv = raw.filter((a) => a !== "--strict" && !(strict && a === "--allow-ahead"));
if (!strict && !argv.includes("--allow-ahead")) argv.push("--allow-ahead");

process.exitCode = await runReconcile(argv);
