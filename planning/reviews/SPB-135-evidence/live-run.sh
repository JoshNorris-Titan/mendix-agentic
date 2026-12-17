#!/usr/bin/env bash
# SPB-135, criterion 3: read-only against the 11.12.6 throwaway (MCP port 7796, already open in Studio Pro).
#   bash live-run.sh <plugin dir> <module> [tests folder]
# probe-writes.mjs itself writes, so it isn't run: its read-backs are made here with the same function and arguments.
# 11.12.6 has no execute_handler, so app-run stops at NO HANDLER before its settings read: that read is made here too.
P="$1/skills/studio-pro-authoring/scripts"; M="${2:-MyFirstModule}"; F="$3"; PORT=7796
W="$(mktemp -d)"; mkdir "$W/.claude"; echo '{}' > "$W/.claude/mendix-project.json"; cd "$W"; export CLAUDE_PROJECT_DIR="$W"
echo "\$ node probe-readonly.mjs $PORT $M"; node "$P/probe-readonly.mjs" $PORT "$M"; echo "exit $?"
echo; echo "\$ node app-run.mjs --status --mcp-port $PORT"; node "$P/app-run.mjs" --status --mcp-port $PORT; echo "exit $?"
echo; echo "\$ node find-affected-tests.mjs --port $PORT --module $M --folder \"$F\" --all $M.Nothing"; node "$P/find-affected-tests.mjs" --port $PORT --module "$M" --folder "$F" --all "$M.Nothing"; echo "exit $?"
echo; echo "reads of probe-writes.mjs (5b/5d, 5g/5i) and app-run.mjs (project settings), by the same function"
cat > reads.mjs <<'JS'
import { pathToFileURL } from "node:url";
const [dir, port, mod] = process.argv.slice(2);
const { probeRead } = await import(pathToFileURL(`${dir}/lib/probe-read.mjs`).href);
for (const a of [
  { documentType: "Security$ModuleSecurity", documentName: mod, depth: 2 },
  { documentType: "DomainModels$DomainModel", documentName: mod, path: "/entities/0/accessRules", depth: 2 },
  { documentType: "Settings$ProjectSettings", depth: 3 },
]) console.log(`=== ${JSON.stringify(a)}\n${(await probeRead(port, a)).slice(0, 1500)}\n`);
JS
node reads.mjs "$P" $PORT "$M"; echo "exit $?"
