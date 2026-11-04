// Finds the mendix-agentic workspace (the folder holding .claude/mendix-project.json) and reads
// its project settings through the suite's one reader (lib/settings.mjs), every default filled in and
// checkoutDir resolved. Starts at CLAUDE_PROJECT_DIR, else the current directory, and walks up.
import { findWorkspace, readSettings, normalize } from "../../../../lib/settings.mjs";

export { findWorkspace };

// No workspace, or a file that doesn't parse: the defaults alone (checkoutDir null).
export function readProject(root) {
  const s = root ? readSettings(root) : null;
  return s && !s.error ? s : normalize({}, null);
}

// Arguments as --name value / --flag, plus positionals. Names in `flags` never take a value.
export function parseArgs(argv, flags = []) {
  const opts = {}; const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (flags.includes(key) || next === undefined || next.startsWith("--")) opts[key] = true;
      else { opts[key] = next; i++; }
    } else rest.push(a);
  }
  return { opts, rest };
}
