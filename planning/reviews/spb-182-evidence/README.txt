SPB-182 evidence (2026-11-05). App: copies of C:\Users\Josh\Mendix\spb-throwaway (SPB Throwaway.mpr +
mprcontents, Mendix 11.12.6), each in a fresh scratch workspace with no .mxcli catalog; mxcli v0.12.0. No Studio Pro.

lint-register.mjs --command now prints (one line):
  mxcli search "anything" -q --format names -p "<app>.mpr"; mxcli lint -p "<app>.mpr" --exclude System

1-before-lint-alone-fast.txt   the old printed command (lint alone) on a copy with no catalog:
                               "Building catalog (fast mode)..."; lint-register --output says BLIND RUN (exit 1).
2-after-printed-line-bash.txt  the new line exactly as printed, run in Bash with "> file 2>&1" appended to the lint:
                               "Loading cached catalog (built 1s ago, full mode)..."; lint-register --output: no
                               BLIND RUN / NO MODE, only the 3 FINDING lines (exit 3, findings not in the empty register).
3-after-printed-line-powershell.txt  same line in Windows PowerShell 5.1 on a third fresh copy (search piped to
                               Out-Null, lint "*> file"): catalog line full mode. The ";" runs in order in both shells.
4-tests.txt                    node --test lint-register.test.mjs guard-exec.test.mjs: 24 pass. New test runs the printed
                               line through bash against a fake mxcli that builds a fast catalog unless a search cached a
                               full one; guard-exec test confirms the line is allowed in Bash and PowerShell.
