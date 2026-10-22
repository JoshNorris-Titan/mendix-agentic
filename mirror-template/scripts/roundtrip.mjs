/**
 * `npm run roundtrip`
 *
 * emit(seed(json)) deep-equals json (object key order included) for every corpus file: the M1 pages
 * (fixtures/model/), Main.ConsultantDashboard (fixtures/expr/) and every
 * fixtures/roundtrip/**\/*-before.json, minus the named, explained exclusions in
 * translator/corpus.ts. Each file also runs one negative control (a dropped sidecar entry must make
 * the round-trip fail). Prints counts and the first difference of any failure; exit 0 only when
 * every file round-trips and every control fails. Details: translator/cli.ts.
 */
import { runRoundtrip } from "../translator/cli.ts";

process.exitCode = await runRoundtrip(process.argv.slice(2));
