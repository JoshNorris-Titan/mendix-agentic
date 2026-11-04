/**
 * `npm run css:verify [-- --json] [-- --keep]` — does the mirror's Sass pipeline reproduce Studio
 * Pro's stylesheet? Logic and the meaning of each state: theme/verify.ts.
 *
 *   PASS     exit 0   the compile equals theme-cache/web/theme.compiled.css byte for byte (inputs newer
 *                      than it but not changing the output are listed as "touched", with a note)
 *   FAIL     exit 1   no input newer, output differs (the pipeline is wrong) — shows the first difference
 *   CHANGED  exit 2   inputs edited or deleted since Studio Pro last compiled AND the output differs
 *                      (or no longer compiles) — lists the files. Red by design while design edits
 *                      are pending: `npm run verify` fails until Studio Pro compiles them (F5) or
 *                      they are reverted
 *   ERROR    exit 3   could not run (compiled file or Mendix Sass missing, bad config)
 *
 * "Input" = a file the compile reads (theme/graph.ts); a newer SCSS file nothing imports (an
 * orphan partial such as theme/web/_unused.scss) is listed under newerNonInputs and never CHANGED.
 *
 * Honours MIRROR_CHECKOUT (src/config.ts). `--json` prints the CssVerifyResult object (schema 1:
 * status, exitCode, message, checkout, checkoutOverridden, compiledCss {path, mtime, mtimeMs,
 * size}, changed [{path, mtime, mtimeMs, deleted?}] (a deleted input carries its folder's mtime),
 * touched [{path, mtime, mtimeMs}], newerNonInputs [{path, mtime, mtimeMs}],
 * scssChecked, inputGraph {files, mapRead, unresolved}, compile, firstDifference) and nothing
 * else on stdout. `--keep` leaves the compile output in ui/.cache/theme/ for inspection.
 */
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = fileURLToPath(import.meta.url);

export async function main(argv, { log = (s) => console.log(s) } = {}) {
  const json = argv.includes("--json");
  const keepOutput = argv.includes("--keep");
  const root = resolve(HERE, "..", "..");
  const { loadConfig } = await import(pathToFileURL(resolve(root, "src", "config.ts")).href);
  const { verifyCss, formatVerify, CSS_VERIFY_EXIT } = await import(pathToFileURL(resolve(root, "theme", "verify.ts")).href);
  let result;
  try {
    result = await verifyCss(loadConfig(), { keepOutput });
  } catch (err) {
    result = {
      schema: 1,
      status: "ERROR",
      exitCode: CSS_VERIFY_EXIT.ERROR,
      message: err instanceof Error ? err.message : String(err),
      checkout: null,
      checkoutOverridden: false,
      compiledCss: null,
      changed: [],
      touched: [],
      newerNonInputs: [],
      scssChecked: 0,
      inputGraph: null,
      compile: null,
      firstDifference: null,
    };
  }
  log(json ? JSON.stringify(result, null, 2) : formatVerify(result));
  return result.exitCode;
}

if (process.argv[1] && resolve(process.argv[1]) === HERE) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(err);
      process.exit(3);
    },
  );
}
