// minimal stdio MCP server with one tool, "ping"
const rl = require('readline').createInterface({ input: process.stdin });
const send = o => process.stdout.write(JSON.stringify(o) + '\n');
rl.on('line', l => { let m; try { m = JSON.parse(l) } catch { return }
  if (m.id === undefined) return;
  if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'tt', version: '1' } } });
  else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'ping', description: 'returns pong', inputSchema: { type: 'object', properties: {} } }] } });
  else if (m.method === 'tools/call') send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'pong-from-project-mcp' }] } });
  else send({ jsonrpc: '2.0', id: m.id, result: {} });
});
