// The jobs behind execute_handler, sorted (lib/handlers.mjs, SPB-258).
import test from "node:test";
import assert from "node:assert/strict";
import { handlerKind, handlerWrites } from "../lib/handlers.mjs";

test("a handler that changes the app counts as a change, and so does one nobody has sorted", () => {
  for (const n of ["batch_translate", "reset_translations", "install_marketplace_module", "a_new_one", "mcp_other_browser_click", "constructor", "", null, undefined]) assert.equal(handlerWrites(n, "11.18.0"), true, String(n));
  for (const n of ["check_translation_status", "find_text_usages", "list_text_containers", "search_mendix_knowledge_base", "mendix_app", "playwright_status", "browser_click", "mcp_studio-pro-playwright_browser_click", "find_marketplace_modules", "mcp_mendix-marketplace_Component_GetComponentIDsByCriteria", "vc_commit", "vc_pull", " Browser_Click "]) assert.equal(handlerWrites(n, "11.18.0"), false, n);
  assert.equal(handlerKind("a_new_one"), null);
});
test("11.15.0 and 11.17.0 keep what they were proven with; a version nobody proved, or none, doesn't", () => {
  for (const v of ["11.15.0", "11.17.0", "11.17.0.108989"]) { assert.equal(handlerWrites("batch_translate", v), false, v); assert.equal(handlerWrites("install_marketplace_module", v), true, v); }
  for (const v of ["11.17.1", "11.17.99", "12.0.0", "", null, undefined]) assert.equal(handlerWrites("batch_translate", v), true, String(v));
});
