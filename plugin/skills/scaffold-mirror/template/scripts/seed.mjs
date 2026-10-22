/**
 * `npm run seed [-- <file.json>… [--page Module.Page] [--out <dir>] | --corpus]`
 *
 * Model JSON (pg_read_page output) → TSX built from library components + its raw sidecar, written
 * to out/seed/ (gitignored): `<Module.Page>.tsx` and `<Module.Page>.raw.json` (keyed by widget
 * name). With no file, seeds the M1 pages from fixtures/model/. `--corpus` seeds every round-trip
 * corpus file to out/seed/corpus/. Details: translator/cli.ts, translator/seed.ts.
 */
import { runSeed } from "../translator/cli.ts";

process.exitCode = await runSeed(process.argv.slice(2));
