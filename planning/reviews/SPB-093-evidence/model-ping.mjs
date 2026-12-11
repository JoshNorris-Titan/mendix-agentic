// SPB-093: does an app's model service answer? Reads %LOCALAPPDATA%\mendix-agentic\<app>.model-token (port and token)
// and lists the app's modules through it. Read-only. Usage: node model-ping.mjs <app>
import { readModelToken } from "../../../plugins/mendix-agentic/lib/model-token.mjs";
const app = process.argv[2];
try {
  const { port, token } = readModelToken(app);
  const r = await fetch(`http://127.0.0.1:${port}/model/units?documentType=Projects%24Module`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
  const body = await r.json().catch(() => null);
  const names = Array.isArray(body) ? body.map((u) => u.name).filter(Boolean) : null;
  console.log(JSON.stringify({ app, port, status: r.status, modules: names ? names.length : null, sample: names?.slice(0, 4) }));
} catch (e) { console.log(JSON.stringify({ app, error: e.cause?.code ?? e.message })); }
