// Look-only git (SPB-147): the read-only git commands, each with the exact options it may carry. A command
// passes only when every word fits its entry, so a shortened option (--dele), an unknown one (--output,
// --open-files-in-pager), a cluster with a letter not listed (-df) or a word that makes it write
// (branch <name>, reflog expire, remote set-url, config --unset) fails, and the git guard treats it as a change:
// refused in a Mendix repo, a question elsewhere. An allow-list on purpose: an option git adds later is a change
// until it is listed here.
//
// Each entry:
//   flags     options with no value
//   valued    options that take a value (--opt=v, --opt v, -Xv, -X v)
//   optval    options whose value is optional and can only be attached (--stat=80, -M50%)
//   shorts    letters that may be clustered (-sb)
//   patterns  other exact shapes (-5)
//   pos       whether non-option words are allowed: true, false, or (words, seenOptions) => boolean
const DIFF_FLAGS = ["-p", "-u", "--patch", "--no-patch", "-s", "--raw", "--stat", "--shortstat", "--numstat", "--summary",
  "--name-only", "--name-status", "--dirstat", "--check", "-z", "--no-color", "--no-renames", "-M", "--find-renames", "-C",
  "--find-copies", "-R", "-a", "--text", "-w", "--ignore-all-space", "-b", "--ignore-space-change", "--ignore-blank-lines",
  "--ignore-space-at-eol", "--minimal", "--patience", "--histogram", "--no-ext-diff", "--no-textconv", "--full-index",
  "--binary", "--abbrev", "--no-prefix", "--color", "--ignore-cr-at-eol", "--color-moved", "-W", "--function-context",
  "--submodule", "--ignore-submodules", "--compact-summary", "--color-words", "--word-diff", "--relative", "--no-relative"];
const DIFF_VALUED = ["--word-diff-regex", "--diff-filter", "-S", "-G", "--src-prefix", "--dst-prefix", "--inter-hunk-context"];
const DIFF_OPTVAL = ["-U", "--unified", "--color-moved", "--color-moved-ws", "--submodule", "--ignore-submodules", "--stat", "--dirstat", "--color", "--abbrev", "--word-diff", "--relative", "-M", "--find-renames", "-C", "--find-copies"];
const LOG_FLAGS = [...DIFF_FLAGS, "--oneline", "--graph", "--all", "--branches", "--tags", "--remotes", "--first-parent",
  "--no-merges", "--merges", "--reverse", "--follow", "--abbrev-commit", "--no-abbrev-commit", "--decorate", "--no-decorate",
  "--date-order", "--topo-order", "--author-date-order", "-i", "--regexp-ignore-case", "-E", "--extended-regexp", "-F",
  "--fixed-strings", "-P", "--perl-regexp", "--all-match", "--invert-grep", "--left-right", "--cherry-pick", "--cherry-mark",
  "--cherry", "--boundary", "--full-history", "--simplify-merges", "--ancestry-path", "--no-walk", "--children", "--parents",
  "-m", "-c", "--cc", "--source", "--use-mailmap", "--no-notes", "--relative-date", "--count", "--pretty",
  "--show-pulls", "--dense", "--sparse", "--remove-empty", "--log-size", "--no-expand-tabs", "-g", "--walk-reflogs", "--left-only",
  "--right-only", "--mailmap", "--notes", "--no-show-signature"];
const LOG_VALUED = ["--format", "--date", "--since", "--until", "--after", "--before", "--author", "--committer", "--grep", "--max-count",
  "-n", "--skip", "-L", "--encoding", "--max-age", "--min-age", "--exclude", "--glob",
  "--since-as-filter", ...DIFF_VALUED];
const LOG_OPTVAL = [...DIFF_OPTVAL, "--notes", "--min-parents", "--max-parents", "--format", "--pretty", "--decorate", "--decorate-refs", "--decorate-refs-exclude", "--branches", "--tags", "--remotes", "--no-walk"];
const LOG = { flags: LOG_FLAGS, valued: LOG_VALUED, optval: LOG_OPTVAL, patterns: [/^-\d+$/], pos: true };
const NAME = /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/;

export const LOOK_ONLY = {
  status: { flags: ["-s", "--short", "-b", "--branch", "--porcelain", "--long", "-v", "--verbose", "-z", "--null", "--ignored",
    "--show-stash", "--ahead-behind", "--no-ahead-behind", "--renames", "--no-renames", "-u", "--untracked-files", "--column",
    "--no-column", "--ignore-submodules"],
    optval: ["--porcelain", "--ignored", "--untracked-files", "--find-renames", "-u", "--column", "--ignore-submodules"], shorts: "sbvz", pos: true },
  diff: { flags: [...DIFF_FLAGS, "--cached", "--staged", "--merge-base", "--exit-code", "--quiet", "--no-index"], valued: DIFF_VALUED, optval: DIFF_OPTVAL, pos: true },
  log: LOG, show: LOG, whatchanged: LOG, "rev-list": LOG,
  shortlog: { flags: ["-s", "--summary", "-n", "--numbered", "-e", "--email", "--all", "--no-merges", "--merges", "-c", "--committer"],
    valued: ["--since", "--until", "--author", "--group"], optval: ["--format", "-w"], shorts: "sne", pos: true },
  cherry: { flags: ["-v"], optval: ["--abbrev"], pos: true },
  "merge-base": { flags: ["--is-ancestor", "--all", "-a", "--fork-point", "--octopus", "--independent"], pos: true },
  "rev-parse": { flags: ["--show-toplevel", "--abbrev-ref", "--short", "--verify", "-q", "--quiet", "--git-dir", "--absolute-git-dir",
    "--git-common-dir", "--is-inside-work-tree", "--is-inside-git-dir", "--is-bare-repository", "--is-shallow-repository",
    "--show-prefix", "--show-cdup", "--symbolic", "--symbolic-full-name", "--all", "--branches", "--tags", "--remotes",
    "--show-superproject-working-tree", "--show-object-format", "--sq"],
    optval: ["--short", "--abbrev-ref", "--path-format", "--branches", "--tags", "--remotes", "--show-object-format"], valued: ["--default", "--git-path"], pos: true },
  branch: { flags: ["--show-current", "-a", "--all", "-r", "--remotes", "-v", "-vv", "--verbose", "--list", "-l", "--no-color",
    "--no-column", "-i", "--ignore-case", "--omit-empty", "--contains", "--no-contains", "--merged", "--no-merged", "--points-at"],
    valued: ["--contains", "--no-contains", "--merged", "--no-merged", "--points-at", "--format", "--sort"], optval: ["--color", "--abbrev"],
    shorts: "arvil", pos: (w, seen) => w.length === 0 || seen.includes("--list") || seen.includes("-l") },
  "ls-files": { flags: ["-c", "--cached", "-d", "--deleted", "-m", "--modified", "-o", "--others", "-i", "--ignored", "-s", "--stage",
    "-u", "--unmerged", "-k", "--killed", "-z", "-t", "-v", "-f", "--directory", "--no-empty-directory", "--exclude-standard",
    "--error-unmatch", "--full-name", "--eol", "--deduplicate"], valued: ["-x", "--exclude", "-X", "--exclude-from",
    "--exclude-per-directory", "--format", "--with-tree"], optval: ["--abbrev"], shorts: "cdmoisukztvf", pos: true },
  "ls-tree": { flags: ["-r", "-d", "-t", "-l", "--long", "-z", "--name-only", "--name-status", "--object-only", "--full-name", "--full-tree"],
    valued: ["--format"], optval: ["--abbrev"], shorts: "rdtlz", pos: true },
  "cat-file": { flags: ["-t", "-s", "-p", "-e"], pos: (w) => w.length === 1 || (w.length === 2 && ["blob", "tree", "commit", "tag"].includes(w[0])) },
  blame: { flags: ["-w", "-s", "-e", "-l", "-t", "-f", "-n", "-c", "-p", "-b", "--porcelain", "--line-porcelain", "--show-name",
    "--show-number", "--root", "--show-stats", "--show-email", "--incremental", "-M", "-C"],
    valued: ["-L", "--since", "--date", "--encoding"], optval: ["--abbrev", "-M", "-C"], shorts: "wsletfncpb", pos: true },
  reflog: { flags: ["--oneline", "--all", "--relative-date", "--abbrev-commit", "--no-abbrev-commit", "--decorate", "--no-decorate", "--pretty"],
    valued: ["-n", "--max-count", "--date", "--since", "--until"], optval: ["--pretty", "--format", "--abbrev"], patterns: [/^-\d+$/],
    pos: (w) => !w.length || !["expire", "delete", "drop", "write"].includes(w[0]) },
  remote: { flags: ["-v", "--verbose", "--push", "--all", "-n"],
    pos: (w) => w.length === 0 || (w.length === 1 && w[0] === "show") || (w.length === 2 && ["show", "get-url"].includes(w[0]) && NAME.test(w[1])) },
  config: { flags: ["--get", "--get-all", "--get-regexp", "--get-urlmatch", "--list", "-l", "--local", "--global", "--system",
    "--worktree", "--show-origin", "--show-scope", "--name-only", "--null", "-z", "--includes", "--no-includes", "--bool", "--int", "--path", "--all"],
    valued: ["--type", "--default", "--file", "-f", "--blob"], shorts: "lz",
    pos: (w, seen) => {
      const get = seen.some((s) => ["--get", "--get-all", "--get-regexp", "--get-urlmatch"].includes(s));
      if (get) return w.length >= 1 && w.length <= 2;
      if (seen.includes("--list") || seen.includes("-l")) return w.length === 0;
      // a key always has a section (user.name): `config <key>` reads in old git and new, and so does
      // `config get <key>` (old git refuses "get" as a key); `config list` reads in both. Any other word
      // (edit, set, unset, rename-section…) is git 2.46's way of changing the config.
      if (w.length === 1) return w[0] === "list" || /^[^.\s]+\..+/.test(w[0]);
      return w.length === 2 && w[0] === "get" && /^[^.\s]+\..+/.test(w[1]); // config get [--all] <key>
    } },
  "for-each-ref": { flags: ["--shell", "--perl", "--python", "--tcl", "--ignore-case", "--omit-empty"],
    valued: ["--format", "--sort", "--count", "--contains", "--no-contains", "--merged", "--no-merged", "--points-at", "--exclude"], pos: true },
  describe: { flags: ["--tags", "--all", "--always", "--long", "--contains", "--exact-match", "--first-parent", "--dirty", "--broken"],
    valued: ["--match", "--exclude"], optval: ["--abbrev", "--dirty", "--broken", "--candidates"], pos: true },
  "name-rev": { flags: ["--name-only", "--tags", "--always", "--no-undefined", "--all"], valued: ["--refs", "--exclude"], pos: true },
  "check-ignore": { flags: ["-v", "--verbose", "-n", "--non-matching", "-q", "--quiet", "--no-index", "-z", "--stdin"], shorts: "vnqz", pos: true },
  "check-attr": { flags: ["-a", "--all", "--cached", "-z", "--stdin"], valued: ["--source"], pos: true },
  "count-objects": { flags: ["-v", "--verbose", "-H", "--human-readable"], shorts: "vH", pos: false },
  "show-ref": { flags: ["--verify", "-q", "--quiet", "--heads", "--tags", "--branches", "--head", "-s", "--hash", "-d", "--dereference", "--exists"],
    optval: ["--abbrev", "--hash"], pos: true },
  version: { flags: ["--build-options"], pos: false },
  grep: { flags: ["-n", "--line-number", "-i", "--ignore-case", "-l", "--files-with-matches", "--name-only", "-L", "--files-without-match",
    "-c", "--count", "-w", "--word-regexp", "-v", "--invert-match", "-E", "--extended-regexp", "-F", "--fixed-strings", "-G",
    "--basic-regexp", "-P", "--perl-regexp", "-I", "-h", "-H", "--full-name", "--cached", "--untracked", "--heading", "--break",
    "-o", "--only-matching", "-q", "--quiet", "--all-match", "-z", "--null", "--column", "-a", "--text", "-r", "--recursive",
    "--no-recursive", "--and", "--or", "--not", "--show-function", "-p", "-W", "--function-context", "--no-color",
    "--exclude-standard", "--no-exclude-standard"],
    valued: ["-e", "-f", "-A", "-B", "-C", "--after-context", "--before-context", "--context", "--max-depth", "-m", "--max-count", "--threads"],
    optval: ["--color"], shorts: "nilLcwvEFGPIhHoqzarpW", pos: true },
  stash: { custom: (r) => (r[0] === "list" ? lookOnly("log", r.slice(1)) : r[0] === "show" ? lookOnly("diff", r.slice(1)) : false) },
  tag: { flags: ["-l", "--list", "-n", "--no-column", "-i", "--ignore-case"], valued: ["--sort", "--contains", "--no-contains", "--merged",
    "--no-merged", "--points-at", "--format"], patterns: [/^-n\d+$/], pos: (w, seen) => w.length === 0 || seen.includes("-l") || seen.includes("--list") },
  worktree: { custom: (r) => r[0] === "list" && r.slice(1).every((x) => ["--porcelain", "-v", "--verbose", "-z"].includes(x)) },
  submodule: { custom: (r) => r[0] === "status" && r.slice(1).every((x) => ["--cached", "--recursive", "--"].includes(x) || !x.startsWith("-")) },
  "diff-tree": { flags: [...DIFF_FLAGS, "-r", "-t", "--no-commit-id", "--root", "--always", "--pretty", "-m", "-c", "--cc"],
    valued: DIFF_VALUED, optval: [...DIFF_OPTVAL, "--pretty", "--format"], pos: true },
  // symbolic-ref with one name reads it; with two it writes
  "symbolic-ref": { flags: ["-q", "--quiet", "--short", "--no-recurse"], pos: (w) => w.length === 1 },
  "show-branch": { flags: ["-a", "--all", "-r", "--remotes", "--list", "--topo-order", "--date-order", "--current", "--sha1-name",
    "--no-name", "--merge-base", "--independent", "--sparse"], optval: ["--more", "--color"], pos: true },
  notes: { custom: (r) => ["show", "list"].includes(r[0]) && r.slice(1).every((x) => !x.startsWith("-") || /^--ref=/.test(x)) },
  // fetch writes only remote-tracking refs from a remote the repo already names: no refspec, no URL
  fetch: { flags: ["--prune", "-p", "-q", "--quiet", "--all", "--dry-run", "--no-tags", "-n",
    "-v", "--verbose", "--progress", "--no-progress"], shorts: "pqnv",
    // a remote, and branch names to fetch into FETCH_HEAD (no refspec with : or + that names a local ref)
    pos: (w) => w.length <= 3 && w.every((x) => NAME.test(x)) && !w.includes("tag") },
  "ls-remote": { flags: ["--heads", "-h", "--tags", "-t", "--branches", "-b", "--refs", "-q", "--quiet", "--exit-code", "--symref", "--get-url"],
    valued: ["--sort"], shorts: "htbq", pos: (w) => w.every((x) => /^[A-Za-z0-9_.\/*-]+$/.test(x)) },
};

// Whether `git <sub> <rest…>` is one of the shapes above.
export function lookOnly(sub, rest) {
  const spec = Object.prototype.hasOwnProperty.call(LOOK_ONLY, sub) ? LOOK_ONLY[sub] : null;
  if (!spec) return false;
  if (spec.custom) return spec.custom(rest);
  const flags = new Set(spec.flags || []), valued = new Set(spec.valued || []), optval = new Set(spec.optval || []);
  const words = [], seen = [];
  for (let i = 0; i < rest.length; i++) {
    const t = rest[i];
    if (t === "--") { words.push(...rest.slice(i + 1)); break; }
    if (!t.startsWith("-") || t === "-") { words.push(t); continue; }
    if ((spec.patterns || []).some((r) => r.test(t))) { seen.push(t); continue; }
    if (t.startsWith("--")) {
      const eq = t.indexOf("=");
      if (eq > 0) {
        const name = t.slice(0, eq);
        if (valued.has(name) || optval.has(name)) { seen.push(name); continue; }
        return false;
      }
      // a valued option that may also stand alone (branch --contains) takes the next word only when it isn't an option
      if (valued.has(t) && i + 1 < rest.length && (!rest[i + 1].startsWith("-") || (t === "--sort" && /^-[\w:()-]+$/.test(rest[i + 1])))) { seen.push(t); i++; continue; }
      if (flags.has(t)) { seen.push(t); continue; }
      return false;
    }
    if (flags.has(t)) { seen.push(t); continue; }
    const x = t.slice(0, 2);
    if (valued.has(x)) {
      if (t.length > 2) { seen.push(x); continue; }
      if (i + 1 >= rest.length || rest[i + 1].startsWith("-")) return false; // -L --output=x: git would write the file
      seen.push(x); i++; continue;
    }
    if (optval.has(x) && t.length > 2) { seen.push(x); continue; }
    // a cluster of short options (-sb), which may end in one that takes a value (-nC2, -nA 3)
    const letters = [...t.slice(1)];
    let ok = !!spec.shorts && letters.length > 1, took = false;
    for (let k = 0; ok && k < letters.length; k++) {
      const c = letters[k];
      if (spec.shorts.includes(c)) { seen.push("-" + c); continue; }
      if (valued.has("-" + c)) {
        seen.push("-" + c);
        if (k === letters.length - 1) { if (i + 1 >= rest.length || rest[i + 1].startsWith("-")) ok = false; else took = true; }
        break;
      }
      ok = false;
    }
    if (ok) { if (took) i++; continue; }
    return false;
  }
  return spec.pos === undefined || spec.pos === true ? true : spec.pos === false ? words.length === 0 : spec.pos(words, seen);
}
