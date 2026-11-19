// SPB-051: read element schemas from a Studio Pro's MCP (ped_get_schema). Read-only.
//   node planning/tools/probe-queue-schema.mjs <port> <Type> [<Type> ...]
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
const [port, ...types] = process.argv.slice(2);
const { rpc } = await connect(Number(port));
console.log(resultText(await rpc("tools/call", { name: "ped_get_schema", arguments: { elementTypes: types } })));
