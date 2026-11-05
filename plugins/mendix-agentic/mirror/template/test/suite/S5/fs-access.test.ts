// @vitest-environment node
/**
 * What the dev server may serve from the checkout (vite.config.ts → checkoutAllow, MIRROR_FS_DENY),
 * decided by Vite's own check (`isFileLoadingAllowed`, the one `/@fs/` and imports go through).
 * The pages need `deployment/web`, `themesource` and `deployment/model/metadata.json`; nothing else
 * of the checkout — above all not `deployment/model/config.json` (the local runtime's credentials),
 * the `.mpr`, `mprcontents/` or `.git/`. Nothing is read or served here: paths only. The live 403 is
 * in shell.browser.test.ts.
 */
import { dirname, resolve } from "node:path";
import { isFileLoadingAllowed, normalizePath, resolveConfig, type ResolvedConfig } from "vite";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { MIRROR_FS_DENY, mirrorViteBase } from "../../../vite.config.ts";

const cfg = loadConfig({ env: {} });
const at = (rel: string) => normalizePath(resolve(cfg.checkout, rel));

async function resolved(extraAllow: string[] = []): Promise<ResolvedConfig> {
  const base = mirrorViteBase(cfg);
  return resolveConfig({ configFile: false, ...base, server: { ...base.server, fs: { ...base.server!.fs, allow: [...base.server!.fs!.allow!, ...extraAllow] } } }, "serve");
}

const SECRET = ["deployment/model/config.json", "deployment/model/model.mdp", "deployment/model/certificates/any.pfx", "deployment/model/lib/x.jar", "Sample App.mpr", "Sample App.mpr.lock", "mprcontents", "mprcontents/ab/cd/x.mxunit", ".git", ".git/config"];
const NEEDED = ["deployment/model/metadata.json", "deployment/web/pages/Sample.Home.js", "deployment/web/index.js", "deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs", "themesource/sample_theme/web/design-properties.json"];

describe("the dev server's file access to the checkout", () => {
  it("serves what the pages read, and refuses the credentials, the model and git", async () => {
    const rc = await resolved();
    for (const rel of NEEDED) expect(isFileLoadingAllowed(rc, at(rel)), rel).toBe(true);
    for (const rel of SECRET) expect(isFileLoadingAllowed(rc, at(rel)), rel).toBe(false);
    // the rest of the checkout is simply not allowed
    expect(isFileLoadingAllowed(rc, at("theme/web/custom-variables.scss"))).toBe(false);
    // nor any sibling checkout
    expect(isFileLoadingAllowed(rc, normalizePath(resolve(cfg.checkout, "..", "main2", "deployment", "web", "index.js")))).toBe(false);
  });

  it("the deny list wins even if the whole folder above the checkout were allowed (e.g. a workspace root)", async () => {
    const rc = await resolved([dirname(cfg.checkout)]);
    for (const rel of SECRET) expect(isFileLoadingAllowed(rc, at(rel)), rel).toBe(false);
    expect(isFileLoadingAllowed(rc, at("deployment/model/metadata.json"))).toBe(true);
    expect(isFileLoadingAllowed(rc, at("DEPLOYMENT/Model/Config.JSON"))).toBe(false);
  });

  it("keeps Vite's own default deny globs", () => {
    for (const g of [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", "**/.git/**"]) expect(MIRROR_FS_DENY).toContain(g);
  });
});
