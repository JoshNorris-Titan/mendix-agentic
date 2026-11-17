#!/usr/bin/env python3
"""
Pre-flight scanner for Mendix nanoflows.

The Studio Pro MCP server cannot read a nanoflow (`ped_find_document`,
`ped_read_document` and `ped_create_document` all reject `Microflows$Nanoflow`),
so before proposing a nanoflow <-> microflow round-trip there is no live way to
ask "does this flow contain something a microflow cannot hold?".

This reads the on-disk `mprcontents/` unit files directly and answers exactly
that question. It does NOT try to render the flow body -- use the round-trip
conversion (or *Duplicate as microflow* and a live read) for that.

IMPORTANT: `mprcontents/` reflects the LAST SAVED state of the model. Save first
(skills/autonomous/scripts/save-app.ps1; never ask the user) before trusting this. The skill's workflow requires a
save anyway (it is the restore point before a destructive Convert), so run this
after that save.

Usage:
    python scan-nanoflows.py [--project DIR] [--name NAME] [--json]

    --project DIR   Mendix app directory (default: current directory).
    --name NAME     Check one nanoflow by document name. Exit code 1 if it
                    carries a round-trip blocker, 0 if it is safe.
    --json          Machine-readable output.

Exit codes:
    0  scan completed; named nanoflow (if any) is safe to round-trip
    1  named nanoflow has at least one BLOCKER
    2  bad usage / project or nanoflow not found
"""

import argparse
import json
import os
import re
import sys

# Activities that exist ONLY in nanoflows. A microflow cannot hold them, so
# "Convert to microflow" has nowhere to put them. Mendix does not document what
# the conversion does with them -- a silent drop is possible and unrecoverable.
BLOCKERS = {
    "Microflows$JavaScriptActionCallAction": "Call JavaScript action (nanoflow-only)",
    "Microflows$NanoflowCallAction": "Call nanoflow (nanoflow-only)",
    "Microflows$SynchronizeAction": "Synchronize (nanoflow variant; microflows have Synchronize to device)",
}

# Error handling values a microflow does not accept. Nanoflows allow only
# Abort and CustomWithoutRollBack; microflows allow Rollback / Custom / Continue.
# PED cannot `set` errorHandlingType, so if a round-trip does not restore these
# values, only Studio Pro can put them back.
NANOFLOW_ONLY_ERROR_HANDLING = {"Abort", "CustomWithoutRollBack"}

ASCII_RUN = re.compile(rb"[\x20-\x7e]{3,120}")


def unit_strings(path):
    with open(path, "rb") as fh:
        return [s.decode("ascii") for s in ASCII_RUN.findall(fh.read())]


def scan(project_dir):
    contents = os.path.join(project_dir, "mprcontents")
    if not os.path.isdir(contents):
        raise SystemExit(
            f"error: no mprcontents/ under {project_dir!r} -- is this a Mendix app directory?"
        )

    found = []
    for dirpath, _, filenames in os.walk(contents):
        for filename in filenames:
            if not filename.endswith(".mxunit"):
                continue
            path = os.path.join(dirpath, filename)
            strings = unit_strings(path)

            # The unit's own $Type is the first one in the file.
            try:
                if strings[strings.index("$Type") + 1] != "Microflows$Nanoflow":
                    continue
            except (ValueError, IndexError):
                continue

            # Unit-level keys are emitted before the nested ObjectCollection, so
            # the first "Name" is the document's own name.
            try:
                name = strings[strings.index("Name") + 1]
            except (ValueError, IndexError):
                name = "<unnamed>"

            blockers = [label for t, label in BLOCKERS.items() if t in strings]
            error_handling = sorted(
                {strings[i + 1] for i, s in enumerate(strings) if s == "ErrorHandlingType"}
                - {""}
            )
            found.append(
                {
                    "name": name,
                    "unit": os.path.relpath(path, project_dir).replace("\\", "/"),
                    "blockers": blockers,
                    "errorHandling": error_handling,
                    "nanoflowOnlyErrorHandling": sorted(
                        set(error_handling) & NANOFLOW_ONLY_ERROR_HANDLING
                    ),
                }
            )

    found.sort(key=lambda r: r["name"].lower())
    return found


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--project", default=".", help="Mendix app directory (default: cwd)")
    ap.add_argument("--name", help="check a single nanoflow by document name")
    ap.add_argument("--json", action="store_true", help="machine-readable output")
    args = ap.parse_args()

    rows = scan(args.project)

    if args.name:
        matches = [r for r in rows if r["name"] == args.name]
        if not matches:
            print(f"error: no nanoflow named {args.name!r} in the last saved model", file=sys.stderr)
            return 2
        if args.json:
            print(json.dumps(matches, indent=2))
        else:
            for r in matches:
                print(f"{r['name']}  ({r['unit']})")
                print(f"  error handling in use : {', '.join(r['errorHandling']) or 'none'}")
                if r["blockers"]:
                    print("  ROUND-TRIP BLOCKED:")
                    for b in r["blockers"]:
                        print(f"    - {b}")
                    print("  -> Do NOT use Convert to microflow. Use the fallback path in SKILL.md.")
                else:
                    print("  no nanoflow-only activities -- safe to round-trip")
        return 1 if any(r["blockers"] for r in matches) else 0

    if args.json:
        print(json.dumps(rows, indent=2))
        return 0

    blocked = [r for r in rows if r["blockers"]]
    print(f"{len(rows)} nanoflow(s) in the last saved model; {len(blocked)} cannot be round-tripped\n")
    print(f"{'name':50} {'JS':3} {'NF':3} {'SYNC':5} error handling")
    print("-" * 92)
    for r in rows:
        labels = " ".join(r["blockers"])
        print(
            f"{r['name']:50} "
            f"{'X' if 'JavaScript' in labels else '.':3} "
            f"{'X' if 'Call nanoflow' in labels else '.':3} "
            f"{'X' if 'Synchronize' in labels else '.':5} "
            f"{','.join(r['errorHandling'])}"
        )
    if blocked:
        print("\nBlocked (use the fallback path, never Convert to microflow):")
        for r in blocked:
            print(f"  {r['name']}: {'; '.join(r['blockers'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
