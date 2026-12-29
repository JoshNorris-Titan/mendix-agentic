// Run by hooks/after-tool.mjs beside itself: finds out whether a clean error check can be believed (lib/error-check.mjs
// findOut) and leaves the answer in .claude/state/last-check.json. node error-check-run.mjs <workspace> <port> <kind>
import path from "node:path";
import { readSettings } from "./settings.mjs";
import { findOut, studioProNow } from "./error-check.mjs";
import { connect, resultText } from "./mcp-rpc.mjs";

const [root, port, kind] = process.argv.slice(2), project = readSettings(root);
let rpc = null;
const ask = async (name, args) => { rpc ??= (await connect(Number(port), { timeoutMs: 20000, client: "mendix-agentic-check" })).rpc; return resultText(await rpc("tools/call", { name, arguments: args })); };
if (project && !project.error) await findOut({ root, stateDir: path.join(root, ".claude", "state"), project, studioPro: studioProNow(project, Number(port) || null), kind, ask });
process.exit(0);
