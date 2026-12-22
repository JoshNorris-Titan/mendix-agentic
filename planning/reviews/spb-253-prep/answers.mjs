import { pathToFileURL } from "node:url";
const r = process.argv[2] + "/";
import fs from "node:fs"; const PV = fs.readFileSync(process.argv[2] + "/skills/autonomous/scripts/config.mjs","utf8").match(/PROVEN_VERSIONS = \[([^\]]+)/)[1].match(/[\d.]+/g);
const im = (p) => import(pathToFileURL(r + p).href);
const [lib, launch, ar, vc, co, mk] = await Promise.all(["hooks/lib.mjs","skills/open-studio-pro/scripts/launch.mjs","skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs","lib/vc-connection.mjs","skills/studio-pro-authoring/scripts/lib/checkout.mjs","skills/marketplace-update/scripts/core.mjs"].map(im));
const vs = "11.12.2 11.12.3 11.12.4 11.12.5 11.12.6 11.12.7 11.12.8 11.12.9 11.13.0 11.14.0 11.15.0 11.16.0 11.16.1 11.17.0 11.17.1 11.18.0".split(" ");
console.log("| Version | connectionKind | errorCheckShape | writesSaveThemselves | unsavedEditsNote | sideBySide | access rules | direct commit/push | hands-off | module update | mf-build form |\n|---|---|---|---|---|---|---|---|---|---|---|");
for (const v of vs) { const [, mi, p] = v.split(".").map(Number);
  const mf = mi >= 17 ? "script" : mi === 12 ? (p === 2 || p === 6 ? "relativeMiddlePoint" : "x, y (ignored on .2 and .6)") : "x, y";
  console.log("| " + [v, lib.connectionKind(v), lib.errorCheckShape(v), lib.writesSaveThemselves(v), co.unsavedEditsNote(v) ? "warns" : "none", launch.sideBySide(v), ar.versionCaps(v).level, vc.provenVersion(v), PV.includes(v), mk.canUpdate(v), mf].join(" | ") + " |"); }
