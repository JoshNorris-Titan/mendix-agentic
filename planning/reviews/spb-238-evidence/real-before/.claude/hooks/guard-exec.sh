#!/bin/sh
# PreToolUse guard for DataConnect — Mendix 11.12.2, host-based, MCP-PRIMARY.
# Registered for BOTH the Bash and PowerShell tools (PowerShell used to bypass this entirely).
# Branch-agnostic, so ONE config protects every working copy.
#
# CHANNEL RULES (see CLAUDE.md):
#   1. `git commit` / `git push` are BLOCKED on any branch — Josh commits from Studio Pro.
#      (A third-party commit loses metadata and can break Mendix Cloud deploy.)
#      `git -C <other-repo>` / `--git-dir` / `--work-tree` are exempt (config-backup repo).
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

# --- 1. git commit / push (any branch) ------------------------------------
if echo "$input" | grep -Eq "${tok}git[[:space:]]"; then
  if echo "$input" | grep -Eq 'git[[:space:]]+(-C[[:space:]]|--git-dir|--work-tree)'; then
    : # targets a different repo — allowed
  elif echo "$input" | grep -Eq "${tok}"'git([[:space:]]+-c[[:space:]]+[^[:space:]]+|[[:space:]]+--?[A-Za-z][^[:space:]]*)*[[:space:]]+(commit|push)([[:space:]]|$|;|&|\||")'; then
    echo "BLOCKED: 'git commit' / 'git push' is not allowed in a Mendix working copy." 1>&2
    echo "Leave changes UNCOMMITTED — Josh reviews and commits/pushes from Studio Pro." 1>&2
    echo "(A CLI commit loses metadata and can break Mendix Cloud deploy. 'git -C <other-repo>' is exempt.)" 1>&2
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
echo "$input" | grep -Eiq 'mxcli(\.exe)?[^|&;]*-c[^|&;]*(CREATE|ALTER|DROP|RENAME|MOVE[[:space:]]|GRANT|REVOKE|DELETE|INSERT|REPLACE|EXECUTE[[:space:]]+SCRIPT)' && is_write=1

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
