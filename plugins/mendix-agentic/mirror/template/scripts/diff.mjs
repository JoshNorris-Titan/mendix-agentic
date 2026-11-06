/**
 * `npm run diff -- [<page>…] [--no-shoot] [--update-baseline] [--verbose]`
 *
 * The session comparison: shoots each page's baseline set again (recorded with `shot <page>
 * --baseline` or `diff --update-baseline`) and compares changed pixels (exact) and computed-style
 * changes by widget name, one summary line per page. Exit 0 nothing differs, 1 something does,
 * 2 usage, a missing baseline or a failed shot (a shot failure, a Sass error or an unsettled theme
 * included, is never reported as a difference).
 *
 * `npm run diff -- [<page>…] --reference [--reached-by <scss file>] | --update-reference`
 *
 * The committed reference pictures in `baselines/` (one shot per mirrored page, tracked in the
 * mirror's git): pixel-exact against them, and with `--reached-by` only on the pages `blast` says
 * that SCSS file's change can reach. The run ends on `VERDICT-THEME moved=N pixels=N` and `VERDICT
 * same=N differs=N theme-changed=N`. `--update-reference` re-shoots and rewrites the whole set,
 * leaving out (and listing in `baselines/left-out.json`) a page that can't be shot cleanly.
 * `npm run diff:reference` is `--reference` over every page.
 *
 * Honours MIRROR_CHECKOUT and MIRROR_REFERENCE_DIR. Details: src/app/cli.ts, src/app/reference.ts,
 * src/app/diff-core.ts.
 */
import { runDiff } from "../src/app/cli.ts";

process.exitCode = await runDiff(process.argv.slice(2));
