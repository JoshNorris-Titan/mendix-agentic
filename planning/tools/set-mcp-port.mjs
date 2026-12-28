// The suite's set-mcp-port.mjs, for this folder's own scripts: sets McpServerPort in one Studio Pro version's row of
// %LOCALAPPDATA%\Mendix\Settings.sqlite, after backing the file up, and waits for a busy one (SPB-333).
// Usage: node set-mcp-port.mjs <version> <port>   Prints the backup path and the before/after port.
import "../../plugins/mendix-agentic/skills/autonomous/scripts/set-mcp-port.mjs";
