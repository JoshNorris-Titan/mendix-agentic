// Finds the mendix-agentic workspace (the folder holding .claude/mendix-project.json) and reads
// its project settings through the suite's one reader (lib/settings.mjs), every default filled in and
// checkoutDir resolved. Starts at CLAUDE_PROJECT_DIR, else the current directory, and walks up.
import { findWorkspace, readSettings, normalize } from "../../../../lib/settings.mjs";

export { findWorkspace };

// No workspace: the defaults alone (checkoutDir null). A file that doesn't parse: the defaults for that
// workspace (checkoutDir <root>/main), with the parse error in `problems`.
export function readProject(root) {
  const s = root ? readSettings(root) : null;
  if (s && !s.error) return s;
  const d = normalize({}, root || null);
  if (s && s.error) d.problems.push(s.error);
  return d;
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
