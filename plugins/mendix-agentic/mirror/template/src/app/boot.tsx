/**
 * Entry point (src/main.tsx calls it). ONE document either way — see ./routes.ts:
 *
 *   /?render=<Module.Page>   the page ALONE. Nothing of the mirror is in the document. What `shot`
 *                            and `diff` load, and what every baseline is of.
 *   /<Module>/<Page>         the app: the same page document, plus the mirror's chrome
 *                            (./Chrome.tsx) in a shadow root below it.
 *   /                        the app, on the page it would open on (./landing.ts).
 *   /?page=<Module.Page>     the old app URL, redirected in place to the path form.
 *
 * There is no shell and no iframe any more (2026-09-17). `#mirror-app` is gone from index.html with
 * them; `#root` is the Mendix page root and is all a page needs.
 *
 * THE URL IS NORMALISED BEFORE ANYTHING READS IT (`history.replaceState`), exactly as it always was
 * for the landing page: the chrome's page picker, its "open the page alone" link and a reload all
 * ask the URL which page this is, and neither "" nor an old-form `?page=` is an answer any more.
 */
import { createRoot } from "react-dom/client";
import { applyUserParam } from "../data/signin.ts";
import { findPage } from "../pages/registry.ts";
import { Chrome, chromeHost } from "./Chrome.tsx";
import { landing } from "./landing.ts";
import { bootPageDocument } from "./PageDocument.tsx";
import { PAGE_PARAM, pageFromPath, RENDER_PARAM, urlForPage } from "./routes.ts";

/** Says it on the document, in the console and (for the ones it has) on the chrome's bar. */
function report(key: "mirrorHomeMissing" | "mirrorSignInError" | "mirrorUrlError", message: string, level: "warn" | "error" = "warn"): void {
  document.documentElement.dataset[key] = message;
  console[level](`[mirror] ${message}`);
}

export function boot(): void {
  const root = document.getElementById("root");
  if (!root) throw new Error("index.html needs #root (the Mendix page root)");
  const q = new URLSearchParams(location.search);
  const alone = q.get(RENDER_PARAM);

  if (alone !== null && alone !== "") {
    void bootPageDocument(root, alone, { param: RENDER_PARAM });
    return;
  }

  // WHO, BEFORE WHERE. `?user=` signs in (src/data/signin.ts), and where `/` opens depends on who
  // is signed in — the login page for nobody, the role's home page otherwise. A parameter naming
  // nobody is loud and then ignored: you get the login page, not a wrong person's dashboard.
  const who = applyUserParam(location.search);
  if (who.error) report("mirrorSignInError", who.error, "error");

  // WHICH PAGE. The path is the URL now; `?page=` is honoured for links written before 2026-09-18
  // and redirected below. Neither naming one means the app's own landing page (./landing.ts).
  const legacy = q.get(PAGE_PARAM);
  const fromPath = pageFromPath(location.pathname);
  if (fromPath === undefined && location.pathname !== "/" && !legacy) {
    report("mirrorUrlError", `${location.pathname} is not a page URL (a page is /<Module>/<Page>, e.g. /Shop/Order_Overview)`, "error");
  }
  const named = fromPath ?? (legacy !== null && legacy !== "" ? legacy : undefined);
  if (named !== undefined && !findPage(named)) {
    // Loud, and then the app opens anyway on its landing page — a typed URL for a page the mirror
    // does not have must not leave a blank document with a message in it.
    report("mirrorUrlError", `"${named}" is not a mirrored page — opening where the app opens instead`, "error");
  }
  const where = landing();
  if (where.insteadOf) {
    // Never silent: the app opens somewhere the mirror has not got.
    report("mirrorHomeMissing", `the app opens on ${where.insteadOf}, which is not a mirrored page — showing ${where.page} instead`);
  }
  const page = named !== undefined && findPage(named) ? named : where.page;
  const url = urlForPage(page, PAGE_PARAM, location.search);
  if (url !== `${location.pathname}${location.search}`) history.replaceState(null, "", url);

  void bootPageDocument(root, page, { param: PAGE_PARAM }).then(() => {
    createRoot(chromeHost()).render(<Chrome />);
    document.documentElement.dataset.mirrorChrome = "ready";
  });
}
