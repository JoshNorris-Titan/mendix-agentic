// Finds the mendix-agentic workspace (the folder holding .claude/mendix-project.json) and reads
// its project facts. Starts at CLAUDE_PROJECT_DIR, else the current directory, and walks up.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export function findWorkspace(start = process.env.CLAUDE_PROJECT_DIR || process.cwd()) {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, ".claude", "mendix-project.json"))) return dir;
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

export function readProject(root) {
  if (!root) return {};
  try {
    return JSON.parse(readFileSync(join(root, ".claude", "mendix-project.json"), "utf8"));
  } catch {
    return {};
  }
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
