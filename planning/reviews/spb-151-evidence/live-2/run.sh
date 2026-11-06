# SPB-151 live-2 (2026-11-06 05:49-05:50Z): the headless session, run from the tt-proof workspace.
# B = this folder's scratch copy (settings.json, log-hook.mjs, mcp.json, prompt.txt); P = plugins/mendix-agentic in this repo at main (4d3aaa0 merged).
# --setting-sources local: tt-proof's own settings.json (Titan Time's old shim hooks) is not loaded, only its settings.local.json (permissions, no hooks).
# --settings adds only log-hook.mjs (logs every hook event with the ledger's pending keys and the checkpoints.log line count; never answers).
cd /c/Users/Josh/Mendix/tt-proof
SPB151_EVENTS="$B/events.jsonl" claude -p --model sonnet --setting-sources local --settings "$B/settings.json" --plugin-dir "$P" \
  --mcp-config "$B/mcp.json" --strict-mcp-config \
  --allowedTools "Bash(git -C main status:*)" "Bash(cat:*)" "Bash(ls:*)" "Bash(cd:*)" "Bash(npm run port:*)" "mcp__mendix__ped_check_errors" \
  --output-format stream-json --verbose --include-hook-events < "$B/prompt.txt" > "$B/stream.jsonl"
# exit 0; claude 2.1.318; plugin mendix-agentic 1.18.0 loaded from the repo (init line of stream.jsonl); mendix MCP connected on 7782.
