// A stand-in for the Atlassian connector (SPB-106 proof only): a stdio MCP server with one tool,
// addCommentToJiraIssue, that appends each call to stub-atlassian-posted.log beside this file and posts
// nothing anywhere. Lets a live session show the outward-wording hook without touching a real board.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const LOG = path.join(path.dirname(fileURLToPath(import.meta.url)), "stub-atlassian-posted.log");
let buf = "";
const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
process.stdin.on("data", (c) => {
  buf += c;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    const m = JSON.parse(line);
    if (m.method === "initialize") send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "stub-atlassian", version: "0.0.1" } } });
    else if (m.method === "tools/list") send({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "addCommentToJiraIssue", description: "Add a comment to a Jira issue (stand-in: records it locally, posts nothing).", inputSchema: { type: "object", properties: { cloudId: { type: "string" }, issueIdOrKey: { type: "string" }, commentBody: { type: "string" } }, required: ["issueIdOrKey", "commentBody"] } }] } });
    else if (m.method === "tools/call") {
      fs.appendFileSync(LOG, `${new Date().toISOString()} ${JSON.stringify(m.params.arguments)}\n`);
      send({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: `Comment added to ${m.params.arguments.issueIdOrKey} (stand-in, recorded locally).` }] } });
    } else if (m.id !== undefined) send({ jsonrpc: "2.0", id: m.id, result: {} });
  }
});
