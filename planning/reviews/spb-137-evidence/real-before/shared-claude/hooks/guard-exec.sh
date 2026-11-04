#!/bin/sh
# PreToolUse guard for Titan Time — Mendix 11.12.2, host-based, MCP-PRIMARY.
# Registered for BOTH the Bash and PowerShell tools (PowerShell used to bypass this entirely).
# Branch-agnostic, so ONE config protects every working copy (main, Release_2, ...).
#
# CHANNEL RULES (see CLAUDE.md):
#   1. git is guarded by .claude/hooks/guard-git.py (see section 1 below). In short:
#      a repo whose root holds a *.mpr is a MODEL repo and allows READ-ONLY git only;
#      every other repo (tests/, titan-agentic-config) may commit and push but may not
#      run the work-destroying forms (reset --hard, checkout -- ., clean -fd, stash clear).
#      `-C` is NO LONGER a blanket exemption — the target is resolved and inspected.
#   2. mxcli is READ-ONLY on this project. Every disk-writing mxcli form is BLOCKED
#      unconditionally, not just while Studio Pro is open, because:
#        - the host mxcli is v0.12.0, whose writes produce a model Mendix 11.12 REFUSES
#          to load, and `mxcli check` does not catch it; and
#        - v0.12.0 has no `--mcp` flag, so it cannot route a write through Studio Pro.
#      Author the model through the Studio Pro MCP server (mcp__mendix__ped_*) instead.
#   3. Docker is retired on this project — `mxcli docker ...` is blocked. Run the app with
#      F5 in Studio Pro (local Jetty + HSQLDB, no container).
#   4. Reads are always allowed — but the on-disk model is STALE whenever Studio Pro has
#      unsaved changes. Save in Studio Pro before trusting any disk read.
#
# Fail-open: any error or non-match exits 0 (allow).
set -u

input="$(cat 2>/dev/null)" || exit 0

# The hook receives the tool-call JSON on stdin, so the command is embedded in a quoted
# string — it is NOT at start-of-line. Anchor on "not preceded by an identifier char"
# instead, which matches at line start, after ; & |, and after the opening JSON quote.
# (The previous anchor only fired when the command followed a ';', so a bare first-position
#  `git commit` or `mxcli exec` slipped through.)
tok='(^|[^A-Za-z0-9_-])'

# --- 1. git: OWNED BY guard-git.py, not by this file ------------------------
# The git rule used to live here as a regex and had three verified defects (all
# documented at the top of .claude/hooks/guard-git.py): it was target-blind, so
# `git -C main commit` on the MODEL repo was allowed; it matched the whole hook
# payload, so one `-C` anywhere — including in the free-text `description` the
# model writes — disabled the block for the entire call; and it only ever looked
# for commit/push, while `git reset --hard` and `git checkout -- .` (which have
# already destroyed uncommitted work here once) sailed through.
#
# A regex cannot do this job: deciding correctly requires resolving each target
# to its enclosing git root and asking whether that root holds a *.mpr, and it
# requires real word-splitting (this project's paths contain spaces).
#
# All that now lives in guard-git.py, registered as its own PreToolUse hook on
# the same Bash|PowerShell matcher. What remains here is the FAIL-CLOSED
# backstop: if a command mentions git but that hook cannot possibly have run,
# block rather than silently leaving the model repo unguarded.
# Command-position only. The payload embeds the command in JSON, so `"` counts as a
# boundary; `'` deliberately does not, or a python one-liner containing 'git' trips it.
if echo "$input" | grep -Eq '(^|[;&|("]|[[:space:]])git(\.exe)?([[:space:]]|$)'; then
  guard_git="$(dirname "$0")/guard-git.py"
  if ! command -v python >/dev/null 2>&1 || [ ! -f "$guard_git" ]; then
    echo "BLOCKED: a git command was issued but the git guard cannot run" 1>&2
    echo "  (missing python or $guard_git)." 1>&2
    echo "This guard fails CLOSED: an unguarded git in a Mendix checkout can commit" 1>&2
    echo "the model or destroy uncommitted work. Restore the hook, then retry." 1>&2
    exit 2
  fi
fi

# --- is mxcli actually invoked? -------------------------------------------
echo "$input" | grep -Eq "${tok}"'(\./)?mxcli(\.exe)?[[:space:]]' || exit 0

# --- help is always read-only (fixes the old false positive on "help exec") -
echo "$input" | grep -Eq -- '(^|[^A-Za-z0-9_-])--help([^A-Za-z0-9_-]|$)|mxcli(\.exe)?[[:space:]]+help([^A-Za-z0-9_-]|$)' && exit 0

# --- 2/3. disk-writing or docker mxcli forms ------------------------------
is_write=0
echo "$input" | grep -Eq '(\./)?mxcli(\.exe)?[^|&;]*[[:space:]](exec|rename|init)([[:space:]]|"|$)' && is_write=1
echo "$input" | grep -Eq '(\./)?mxcli(\.exe)?[^|&;]*[[:space:]]widget[[:space:]]+init'             && is_write=1
echo "$input" | grep -Eiq 'mxcli(\.exe)?[^|&;]*-c[^|&;]*(CREATE|ALTER|DROP|RENAME|MOVE[[:space:]]|GRANT|REVOKE|DELETE|INSERT|REPLACE)' && is_write=1

if [ "$is_write" -eq 1 ]; then
  echo "BLOCKED: mxcli is read-only on this project." 1>&2
  echo "This model is Mendix 11.12.2; the host mxcli is v0.12.0, whose disk writes produce a" 1>&2
  echo "model 11.12 refuses to load (and 'mxcli check' does NOT catch it)." 1>&2
  echo "Author through the Studio Pro MCP server instead:" 1>&2
  echo "  mcp__mendix__ped_get_schema -> ped_create_document / ped_update_document -> ped_check_errors" 1>&2
  exit 2
fi

if echo "$input" | grep -Eq '(\./)?mxcli(\.exe)?[^|&;]*[[:space:]]docker([[:space:]]|$)'; then
  echo "BLOCKED: the Docker workflow is retired on this project." 1>&2
  echo "Run the app locally with F5 in Studio Pro (Jetty + HSQLDB, no container)." 1>&2
  echo "Query the running app with: mxcli oql --direct --host localhost --port <admin-port> ..." 1>&2
  exit 2
fi

exit 0
