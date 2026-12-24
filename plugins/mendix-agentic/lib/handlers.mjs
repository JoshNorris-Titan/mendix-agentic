// The jobs Studio Pro keeps behind its connection's execute_handler, sorted by what they change (SPB-258): the one list
// the hooks ask. A name this list doesn't know counts as a change to the app, so a job a newer Studio Pro brings gets
// the restore point, the which-app check and the error check until someone has looked at it and put it here.
//   read    changes nothing in the app
//   run     runs, stops or uses the running app, or its data: the app's files stay as they are (guard-handlers.mjs
//           decides on running and stopping)
//   vc      version control: guard-handlers.mjs's and version-control's own rules
//   module  installs a Marketplace module: a restore point, and no document the error check could name
//   model   changes documents it doesn't name one by one, so the whole app owes a check
// Asked of the live connection with query_handlers (list) on 11.15.0, 11.17.0 and 11.18.0; ask again on a new version
// (planning/tools/prove-version.mjs, reads/handlers, fails on a name that isn't here).
import { LOOSE_HANDLERS, release } from "./studio-pro-versions.mjs";

const KIND = {
  check_translation_status: "read", find_text_usages: "read", list_text_containers: "read", find_marketplace_modules: "read", "mcp_mendix-marketplace_component_getcomponentidsbycriteria": "read" /* 11.17: the same search */, search_mendix_knowledge_base: "read",
  mendix_app: "run", playwright_status: "run",
  vc_commit: "vc", vc_push: "vc",
  install_marketplace_module: "module",
  batch_translate: "model", reset_translations: "model",
};
const key = (name) => String(name ?? "").trim().toLowerCase();
// "read", "run", "vc", "module" or "model"; null for one nobody has sorted
export function handlerKind(name) {
  const k = key(name);
  if (Object.hasOwn(KIND, k)) return KIND[k];
  // the Playwright browser's: browser_click, on 11.18 mcp_studio-pro-playwright_browser_click
  return /^(mcp_studio-pro-playwright_)?browser_[a-z_]+$/.test(k) ? "run" : /^vc_/.test(k) ? "vc" : null;
}
// Does this call change the app's files? On the versions proven before the list was made (LOOSE_HANDLERS) only a module
// install counts, as it always did there.
export function handlerWrites(name, version) {
  const kind = handlerKind(name);
  if (kind === "module") return true;
  if (LOOSE_HANDLERS.has(release(version))) return false;
  return kind === null || kind === "model";
}
