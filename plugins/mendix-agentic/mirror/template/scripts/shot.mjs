/**
 * `npm run shot -- <page> [--role R] [--width W] [--case C] [--all] [--baseline]`
 *
 * Screenshots a mirrored page on the mirror's own dev server (127.0.0.1, random port) and dumps its
 * computed styles keyed by widget name. One PNG by default (1280, the page's default role); --all
 * for the width × role-group matrix. Fails (exit 1, nothing written) on an unresolved marker, when
 * the stylesheets never reach "ready", on a missing asset (HTTP ≥ 400, a failed request, a font face
 * that did not load), an off-host request (blocked), a theme that did not compile or settle, or a
 * Mendix version mismatch. Output: out/shots/<Module.Page>/<current|baseline>/.
 * Honours MIRROR_CHECKOUT and MIRROR_MENDIX_INSTALL. Details: src/app/cli.ts, src/app/shot-core.ts.
 */
import { runShot } from "../src/app/cli.ts";

process.exitCode = await runShot(process.argv.slice(2));
