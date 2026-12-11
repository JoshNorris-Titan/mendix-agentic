// SPB-077: one ped_update_document on a microflow in tt-proof (documentation changed), then the .mpr time compared.
// node spb077-write.mjs list | write <Module.Microflow> <text>
import fs from "node:fs";
const R = "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic-sb/";
const { connect, resultText } = await import(R + "plugins/mendix-agentic/lib/mcp-rpc.mjs");
const { planToken, loadApps } = await import(R + "planning/tools/apps.mjs");
const A = loadApps().apps["tt-proof"];
const [cmd, name, text] = process.argv.slice(2);
const t = () => fs.statSync(A.mpr).mtime.toISOString();
if (cmd === "list") {
  const [port, token] = planToken("tt-proof");
  const r = await fetch(`http://127.0.0.1:${port}/model/units?documentType=Microflows%24Microflow`, { headers: { Authorization: `Bearer ${token}` } });
  const all = await r.json();
  console.log(all.map((u) => u.$QualifiedName).filter((q) => /^Main\./.test(q)).slice(0, 15).join("\n"), "\ntotal", all.length);
  const m = await fetch(`http://127.0.0.1:${port}/model/units?documentType=Projects%24Module`, { headers: { Authorization: `Bearer ${token}` } });
  console.log("modules:", (await m.json()).map((u) => u.name).join(", "));
  process.exit(0);
}
const { rpc } = await connect(A.port);
const [mod, mf] = name.split(".");
const before = t();
const read = async () => resultText(await rpc("tools/call", { name: "ped_read_document", arguments: { documentType: "Microflows$Microflow", documentName: name, paths: ["/documentation"] } }));
console.log("read before:", (await read()).slice(0, 300));
const r = await rpc("tools/call", { name: "ped_update_document", arguments: { documentType: "Microflows$Microflow", documentName: name, operations: [{ path: "/documentation", operation: { type: "set", value: text } }] } });
console.log("update isError:", !!r.isError, "reply:", resultText(r).slice(0, 400));
console.log("read after:", (await read()).slice(0, 300));
await new Promise((res) => setTimeout(res, 8000));
const after = t();
console.log(JSON.stringify({ mprBefore: before, mprAfter8s: after, unchanged: before === after }));
