// Which process serves which MCP port right now, from Windows' HTTP listener table (netsh http show servicestate,
// no admin rights needed): one JSON line, { "<pid>": [port, ...] }; {} when nothing serves MCP, and null when the
// table can't be read. Read-only. launch-core.ps1 uses it to prove a new Studio Pro serves its own port, and that the
// other Studio Pros of the version still serve theirs after a side-by-side launch (SPB-049).
//   node mcp-ports.mjs
import { mcpPorts } from "../../studio-pro-authoring/scripts/lib/app-identity.mjs";

console.log(JSON.stringify(mcpPorts()));
