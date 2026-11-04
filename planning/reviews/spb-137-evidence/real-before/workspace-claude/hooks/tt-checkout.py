#!/usr/bin/env python3
r"""Resolve the Titan Time checkout that a PARENT (management-home) session acts on.

Why this exists
---------------
`..\README.md` -> "Why the parent is not the Claude project dir" says three guard
rails resolve through $CLAUDE_PROJECT_DIR and all three fail SILENTLY when it
points at the parent. Two of them genuinely do:

  * pre-write-checkpoint.sh does `cd "$CLAUDE_PROJECT_DIR"; git stash create`.
    The parent is not a git repo at all, so the stash fails, `|| exit 0` swallows
    it, and every MCP write runs with no restore point and no message saying so.
  * post-write-remind.sh resolves tools/mirror_hint.py relative to its own dir,
    which at the parent is a path that does not exist; `|| true` swallows that too.

The other two (guard-git.py, guard-exec.sh) are already location-independent:
guard-git.py resolves every target to its enclosing git root and asks whether that
root holds a *.mpr, and guard-exec.sh finds its sibling via dirname "$0". They are
delegated to unchanged.

So the parent's hooks are SHIMS: they resolve the checkout here, then exec the
checkout's real hook with CLAUDE_PROJECT_DIR pointed at it. One copy of the logic,
in the checkout, where it is maintained. Nothing is forked.

Resolution rule
---------------
Mirrors tt-instance.ps1's Write-ParentMcp, which picks the port for the parent's
.mcp.json from the same manifest: prefer the instance named `main`, else a sole
`long-lived` one, else a sole instance. Anything ambiguous is an ERROR here rather
than a guess -- the parent binds to one arbitrary instance, and a wrong guess would
checkpoint the wrong checkout, which is worse than not checkpointing at all.

Prints the checkout path (forward slashes, for sh) to stdout. Exit 1 with a reason
on stderr when it cannot be resolved; callers decide open or closed from that.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))          # <parent>/.claude/hooks
PARENT = os.path.dirname(os.path.dirname(HERE))            # <parent>
MANIFEST = os.path.join(PARENT, "instances.json")


def fail(msg):
    sys.stderr.write("tt-checkout: %s\n" % msg)
    return 1


def main():
    try:
        # PowerShell writes this file, so tolerate a BOM.
        with open(MANIFEST, encoding="utf-8-sig") as fh:
            data = json.load(fh)
    except Exception as exc:
        return fail("cannot read %s (%s)" % (MANIFEST, exc))

    instances = [i for i in (data.get("instances") or []) if i.get("path")]
    if not instances:
        return fail("no instances with a path in %s" % MANIFEST)

    named = [i for i in instances if str(i.get("id", "")).lower() == "main"]
    longlived = [i for i in instances if i.get("role") == "long-lived"]
    if len(named) == 1:
        pick = named[0]
    elif len(longlived) == 1:
        pick = longlived[0]
    elif len(instances) == 1:
        pick = instances[0]
    else:
        return fail(
            "ambiguous: %d instances, none named 'main' and not exactly one "
            "'long-lived'. Name one 'main' in instances.json, or run this session "
            "from inside the checkout." % len(instances))

    path = pick["path"]
    if not os.path.isdir(path):
        return fail("instance '%s' points at %s, which does not exist"
                    % (pick.get("id"), path))
    if not os.path.isdir(os.path.join(path, ".claude", "hooks")):
        return fail("%s has no .claude/hooks -- nothing to delegate to" % path)

    sys.stdout.write(path.replace("\\", "/"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
