// One document read for the connection re-test (probe-readonly.mjs, probe-writes.mjs), through readDocument so it works on
// every connection, with what the connection itself answered kept in the text: whether it took `depth`, and if not, its
// refusal in its own words. Never throws: a failed read is an answer the probe records.
import { connect, readDocumentFull } from "./mcp.mjs";

export async function probeRead(port, { documentType, documentName = null, path, depth }) {
  const started = Date.now();
  const ms = () => `${Date.now() - started} ms`;
  const refusal = (said) => `DEPTH REFUSED by the connection: ${said}\n`;
  let client;
  try {
    client = await connect(port); // a connection per probe, so each one shows the answer to depth itself
    const read = await readDocumentFull(client, documentType, documentName, { depth, path });
    const how = (await client.kind()) === "script" ? "read with lisp_run_script"
      : read.refused ? `read path by path, ${read.calls} call(s)` : `depth ${depth} accepted`;
    return `${read.refused ? refusal(read.refused) : ""}OK (${ms()}) ${how}\n${JSON.stringify(read.result)}`;
  } catch (e) {
    return `${client && client._depthRefused ? refusal(client._depthRefused) : ""}ERROR (${ms()}) ${e.message}`;
  }
}
