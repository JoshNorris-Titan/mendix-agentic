/**
 * `npm run patch -- <Page> [--tsx <file>] [--baseline <json>] [--out <file>] [--rename old=new]…`
 *
 * A designer's TSX edit → a DRY-RUN patch file for the Studio Pro page API (pg_patch_page):
 * out/patches/<Module.Page>.json, with a page_edit_ledger.py `record` command for every replace's
 * before-value (into a ledger file of its own per run), per-op warnings for the ops not proven to take
 * effect, and `revert` ops that undo the whole patch (removes, adds and key order included, which the
 * ledger cannot). Never calls the model. Exit 0 with ops or with an empty op list (nothing changed),
 * 1 on a refusal, 2 on usage. Details: translator/patch/patch.ts, translator/patch/cli.ts.
 */
import { runPatch } from "../translator/patch/cli.ts";

process.exitCode = await runPatch(process.argv.slice(2));
