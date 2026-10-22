/**
 * `npm run port -- <Page> [options]` — M5 P2's whole-page port (plan §5 P2, decision D2).
 *
 * Dry run by default: it reads the page, builds the exact `pg_patch_page` request it WOULD send,
 * runs the five pre-flight checks, and stops. Writing needs `--apply --i-have-a-gate --instance <id>`,
 * because a model write is a gated change. Details and every option: translator/port/cli.ts.
 */
import { runPortCli } from "../translator/port/cli.ts";

process.exitCode = await runPortCli(process.argv.slice(2));
