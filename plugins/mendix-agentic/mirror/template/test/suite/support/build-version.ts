/**
 * Makes a temporary checkout copy's build name another Mendix install (0.0.0), for the tests that
 * check a version MISMATCH is refused (shot) or shown (the dev banner). src/config.ts →
 * readBuildInstallVersion reads deployment/web/rollup.config.mjs first when there is one, so:
 *   - a build with one (some 11.12 builds) gets its install path rewritten;
 *   - a build without one (11.15; 11.12.6 — the version is in dist/chunks' names or variables.gradle)
 *     gets a one-line rollup.config.mjs naming the 0.0.0 install, deleted again by the undo (SPB-174).
 * Returns the undo. Every write goes through checkout-copy's guards (never the real checkout).
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { deleteInCopy, readInCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";

const ROLLUP = "deployment/web/rollup.config.mjs";

export function nameOtherInstall(copy: string, pinned: string): () => void {
  const from = `Mendix/${pinned}/modeler/`;
  const to = "Mendix/0.0.0/modeler/";
  if (existsSync(resolve(copy, ROLLUP))) {
    const text = readInCopy(copy, ROLLUP);
    if (!text.includes(from)) throw new Error(`${ROLLUP} in the copy does not name ${from}`);
    writeInCopy(copy, ROLLUP, text.split(from).join(to));
    return () => void writeInCopy(copy, ROLLUP, text);
  }
  writeInCopy(copy, ROLLUP, `import "C:/Program Files/${to}tools/stand-in.mjs"; // a test's stand-in (test/suite/support/build-version.ts)\n`);
  return () => deleteInCopy(copy, ROLLUP);
}
