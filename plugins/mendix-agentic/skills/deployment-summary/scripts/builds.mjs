#!/usr/bin/env node
// deployment-summary: which build each Mendix Cloud environment runs. Read-only (GET only).
//
//   node builds.mjs [--app <Mendix Cloud project ID>] [--subdomain <v1 app id>] [--workspace <dir>]
//
// Prints one line per environment: Mode, Status, ModelVersion and the commit it was built from
// (the last part of ModelVersion). The token, the app and the HTTP calls come from the suite's shared
// Mendix Cloud client (lib/mendix-cloud.mjs): Josh's saved token (mx:deployment:read), GET only, and
// .claude/mendix-project.json cloud.subdomain / cloud.appId. Exit codes: 0 ok, 1 error, 2 no token or no app.

import path from "node:path";
import { projectSettings } from "../../../lib/settings.mjs";
import { createClient, readToken, resolveSubdomain, NO_TOKEN_MESSAGE } from "../../../lib/mendix-cloud.mjs";

const argv = process.argv.slice(2);
const opts = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) opts[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
}
const fail = (msg, code = 1) => { console.log(msg); process.exit(code); };
const workspace = path.resolve(typeof opts.workspace === "string" ? opts.workspace : process.env.CLAUDE_PROJECT_DIR || process.cwd());
const project = projectSettings(workspace);

let TOKEN = null;
try { TOKEN = readToken(); } catch (e) { fail(e.message, 2); }
if (!TOKEN) fail(NO_TOKEN_MESSAGE, 2);

try {
  const client = createClient({ token: TOKEN });
  const sub = await resolveSubdomain(client, workspace, project, { subdomain: opts.subdomain, app: opts.app })
    .catch((e) => (e.code === "NO-APP" ? fail(e.message, 2) : Promise.reject(e)));
  const envs = await client.get(`${client.v1}/apps/${encodeURIComponent(sub)}/environments`);
  console.log(`=== ${sub} ===`);
  for (const e of envs) {
    const commit = String(e.ModelVersion || "").split(".").pop();
    console.log(`${e.Mode.padEnd(12)} ${String(e.Status).padEnd(8)} ${String(e.ModelVersion).padEnd(20)} commit=${commit}`);
  }
} catch (err) {
  fail(`ERROR: ${err.message}`);
}
