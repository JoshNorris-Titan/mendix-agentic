#!/usr/bin/env python3
"""PreToolUse git guard — decides from the RESOLVED TARGET, not from flag shapes.

Replaces the git half of guard-exec.sh, which had three verified defects:

  1. Target-blind. It asked "does a -C appear?", never "which repo?", so
     `git -C main commit` (the MODEL repo) was ALLOWED while bare `git commit`
     was blocked. The exemption existed for the config/e2e repos and leaked to
     every repo on the machine.
  2. Whole-payload matching. It grepped the entire hook JSON, so ONE `-C`
     anywhere — including inside the free-text `description` field the model
     writes — disabled the block for the whole tool call. Verified: the
     ordinary e2e phrasing `git -C tests fetch && git commit -am x` was allowed.
  3. commit/push only. `git checkout -- .`, `git restore .`, `git reset --hard`
     and `git clean -fd` destroy uncommitted work outright and were not merely
     unguarded, they were ALLOW-LISTED in settings.json. The e2e-autofix ledger
     records `git reset --hard origin/main` destroying 17 lines of Josh's
     uncommitted work; an unstaged change is in no object store, so reflog,
     stash and fsck all had nothing to recover from.

The rule now:

  * A MODEL repo (its git root holds a *.mpr) allows READ-ONLY git only.
    Josh commits from Studio Pro; a CLI commit loses metadata and can break
    Mendix Cloud deploy. Working-tree-destroying git is banned there too,
    because an UNSAVED Studio Pro edit is in no object store at all.
  * ANY repo — including tests/ and titan-agentic-config, where committing is
    legitimate — denies the small set of forms whose only effect is to destroy
    uncommitted work.
  * Anything unparseable that mentions git is DENIED. This hook fails CLOSED;
    a guard that fails open is not a guard.

Exit 2 blocks the tool call and returns stderr to the model.
"""
import json
import os
import re
import shlex
import sys

# Read-only git in a model repo. Allow-list, not deny-list: a subcommand git
# adds next year, or a local alias, is denied rather than silently missed.
READONLY = {
    "status", "diff", "log", "show", "rev-parse", "branch", "ls-files",
    "ls-tree", "cat-file", "for-each-ref", "describe", "blame", "shortlog",
    "remote", "rev-list", "name-rev", "check-ignore", "check-attr", "config",
    "count-objects", "grep", "whatchanged", "reflog", "fetch", "version",
    "help", "bundle", "verify-pack", "cherry",
}

# Destroys uncommitted work in ANY repo, model or not. `stash` is here for the
# model repo (Tier 1 denies it as a non-READONLY subcommand); the destructive
# stash verbs are caught separately in destructive_anywhere().
ALWAYS_DENY_IN_MODEL = {
    "commit", "push", "stash", "clean", "reset", "checkout", "restore",
    "switch", "pull", "merge", "rebase", "cherry-pick", "revert", "am",
    "apply", "worktree", "filter-branch", "update-ref", "gc", "prune",
    "rm", "mv", "add", "sparse-checkout", "replace", "notes",
}

INTERPRETERS = {
    "sh", "bash", "zsh", "powershell", "pwsh", "cmd", "iex",
    "invoke-expression", "xargs", "find", "eval",
}

CD_VERBS = {"cd", "chdir", "pushd", "set-location", "sl", "push-location"}

# Statement separators: ; && || | and newlines.
SEP = re.compile(r"\s*(?:&&|\|\||[;&|\n])\s*")
# git at a COMMAND POSITION: start of a statement, or straight after a separator.
# Deliberately NOT "git appears anywhere" — a command that merely mentions the
# word (`grep git log.txt`, a python one-liner containing 'git') must not be
# dragged into the fail-closed path, or ordinary work starts getting blocked.
GIT_INVOKE = re.compile(r"(?:^|[;&|\n(]\s*)\s*git(?:\.exe)?(?:\s|$)", re.I)
# An interpreter that could hide a git call from the tokenizer.
INTERP_HEAD = re.compile(
    r"^\s*(?:sh|bash|zsh|powershell|pwsh|cmd|iex|invoke-expression|xargs|find|eval)\b",
    re.I)
GIT_WORD = re.compile(r"(^|[^A-Za-z0-9_-])git(\.exe)?([^A-Za-z0-9_-]|$)", re.I)
# Unexpanded variables, checked ONLY against resolved -C/--git-dir values so
# that a legitimate `git log --format=%H` is not caught.
VARIABLE = re.compile(r"[$`]|%[A-Za-z_][A-Za-z0-9_]*%")


def die(msg):
    sys.stderr.write("BLOCKED: %s\n" % msg)
    sys.exit(2)


def repo_root(path):
    """Nearest enclosing git repo root, or None. realpath() first so a junction
    or symlink cannot alias a model repo into looking like something else."""
    try:
        d = os.path.realpath(path)
    except OSError:
        return None
    while True:
        if os.path.exists(os.path.join(d, ".git")):
            return d
        parent = os.path.dirname(d)
        if parent == d:
            return None
        d = parent


def is_model_repo(path):
    """True when the enclosing repo root holds a *.mpr — i.e. a Mendix checkout."""
    root = repo_root(path)
    if root is None:
        return None  # unknown; caller decides (we fail closed)
    try:
        return any(n.lower().endswith(".mpr") for n in os.listdir(root))
    except OSError:
        return None


def destructive_anywhere(sub, toks):
    """Forms whose only effect is to destroy uncommitted work. Denied in EVERY
    repo, including the ones where committing is allowed."""
    rest = toks[1:] if toks else []
    if sub == "reset":
        if any(t in ("--hard", "--merge", "--keep") for t in rest):
            return "`git reset --hard/--merge/--keep` discards uncommitted work irrecoverably"
    if sub == "clean":
        if any(re.match(r"^-[a-zA-Z]*[fdx]", t) for t in rest):
            return "`git clean -f/-d/-x` deletes untracked files irrecoverably"
    if sub in ("checkout", "restore"):
        # Pathspec forms overwrite the working tree. `checkout <branch>` and
        # `checkout -b <new>` are safe (git refuses when work would be lost).
        if "--" in rest or "." in rest or any(t.endswith("/") for t in rest):
            return ("`git %s` with a pathspec overwrites working-tree files "
                    "irrecoverably" % sub)
    if sub == "stash" and rest and rest[0] in ("drop", "clear"):
        return "`git stash %s` deletes stashed work irrecoverably" % rest[0]
    return None


def main():
    try:
        payload = json.load(sys.stdin)
    except Exception:
        sys.exit(0)

    # ONLY the command field. Never the whole payload, never `description` --
    # that is defect #2 above.
    tool_input = payload.get("tool_input") or {}
    cmd = tool_input.get("command") or ""
    if not isinstance(cmd, str) or not cmd.strip():
        sys.exit(0)
    # Fast path only: no `git` token anywhere means nothing to judge. Precision
    # lives in the per-statement loop below -- screening on GIT_INVOKE here would
    # skip `echo x | xargs git commit`, whose git is not at a command position
    # in the FULL string but is very much a git call once split.
    if not GIT_WORD.search(cmd):
        sys.exit(0)

    cwd = payload.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()

    for raw in SEP.split(cmd):
        stmt = raw.strip()
        if not stmt:
            continue
        # A statement matters if it INVOKES git, or is an interpreter that could
        # be hiding one. `git` merely appearing as text is not enough.
        relevant = bool(GIT_INVOKE.search(raw)) or bool(
            INTERP_HEAD.match(stmt) and GIT_WORD.search(stmt))
        if not relevant:
            # Still track directory changes in non-git statements.
            try:
                toks = shlex.split(stmt, posix=True)
            except ValueError:
                continue
            if toks and os.path.basename(toks[0]).lower() in CD_VERBS and len(toks) > 1:
                cwd = os.path.normpath(os.path.join(cwd, toks[1]))
            continue

        try:
            toks = shlex.split(stmt, posix=True)
        except ValueError:
            die("could not parse this git command. Refusing.\n"
                "  Run the git part as its own simple, quoted command.")
        if not toks:
            continue
        while toks and toks[0] in ("&", "sudo", "env", "time", "exec", "nohup"):
            toks.pop(0)
        if not toks:
            continue

        head = os.path.basename(toks[0]).lower()
        if head in CD_VERBS:
            if len(toks) > 1:
                cwd = os.path.normpath(os.path.join(cwd, toks[1]))
            continue
        if head in INTERPRETERS:
            die("git invoked through %s cannot be analysed. Run git directly." % head)
        if head not in ("git", "git.exe"):
            continue

        # Collect -C / --git-dir / --work-tree targets and the subcommand.
        targets, sub, i = [], None, 1
        while i < len(toks):
            t = toks[i]
            if t == "-C" and i + 1 < len(toks):
                targets.append(toks[i + 1]); i += 2; continue
            if t.startswith("-C") and len(t) > 2:
                targets.append(t[2:]); i += 1; continue
            matched = False
            for flag, to_parent in (("--work-tree", False), ("--git-dir", True)):
                if t == flag and i + 1 < len(toks):
                    v = toks[i + 1]
                    targets.append(os.path.dirname(v) if to_parent else v)
                    i += 2; matched = True; break
                if t.startswith(flag + "="):
                    v = t.split("=", 1)[1]
                    targets.append(os.path.dirname(v) if to_parent else v)
                    i += 1; matched = True; break
            if matched:
                continue
            if t == "-c" and i + 1 < len(toks):
                i += 2; continue
            if t.startswith("-"):
                i += 1; continue
            sub = t
            break
        if sub is None:
            continue
        sub = sub.lower()
        subtoks = toks[i:]

        # Destructive-everywhere check runs regardless of which repo.
        reason = destructive_anywhere(sub, subtoks)
        if reason:
            die("%s.\n"
                "  This has already destroyed uncommitted work in this project once\n"
                "  (see e2e-autofix/ledger.md). Commit or stash deliberately instead." % reason)

        if not targets:
            # Bare git: resolve against the tracked cwd.
            model = is_model_repo(cwd)
            if model is None:
                if sub in ALWAYS_DENY_IN_MODEL:
                    die("cannot resolve a git repo for '%s'; refusing '%s'." % (cwd, sub))
                continue
            if model and sub not in READONLY:
                die("'git %s' targets the Mendix checkout at %s.\n"
                    "  Model changes stay UNCOMMITTED -- Josh reviews, saves and commits\n"
                    "  from Studio Pro. A CLI commit loses metadata and can break the\n"
                    "  Mendix Cloud deploy." % (sub, repo_root(cwd)))
            continue

        for tg in targets:
            if VARIABLE.search(tg):
                die("git target '%s' contains an unexpanded variable; the guard\n"
                    "  cannot tell which repo it resolves to. Use a literal path." % tg)
            d = tg if os.path.isabs(tg) else os.path.join(cwd, tg)
            model = is_model_repo(d)
            if model is None:
                die("cannot resolve a git repo for '%s'; refusing." % tg)
            if model and sub not in READONLY:
                die("'git %s' targets the Mendix checkout at %s.\n"
                    "  Model changes stay UNCOMMITTED -- Josh reviews, saves and commits\n"
                    "  from Studio Pro. A CLI commit loses metadata and can break the\n"
                    "  Mendix Cloud deploy.\n"
                    "  ('git -C <repo>' is NOT a blanket exemption any more -- the guard\n"
                    "   now checks what the target actually is.)" % (sub, repo_root(d)))

    sys.exit(0)


if __name__ == "__main__":
    main()
