/**
 * `npm run blast -- <scss file | selector> [--against <file>] [--json] [--verbose]`
 *
 * Which pages a style rule reaches. For a file: the rules that changed against git HEAD (read-only,
 * `git -C <checkout> show HEAD:<path>`), found by compiling the theme with and without the change.
 * For a selector: the compiled rules matching it. Custom properties — on :root, on a class, inside
 * @media — are followed to the rules that use them, their effective value compared per selector and
 * at-rule. The classes in those rules are searched across every deployment/web/pages/*.js (and the
 * layouts they use). A file argument must be one of the theme's SCSS sources; it is canonicalised
 * (on-disk case) before git reads it. Honours MIRROR_CHECKOUT. Details: src/app/blast.ts.
 */
import { runBlast } from "../src/app/cli.ts";

process.exitCode = await runBlast(process.argv.slice(2));
