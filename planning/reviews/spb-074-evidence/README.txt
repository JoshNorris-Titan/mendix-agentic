SPB-074 evidence (2026-12-09, studio-box)

probe-absent-11.17.txt     sign-in-box.mjs --tree against Studio Pro 11.17.0 with the Ameristar proof copy open (pid 11440): absent.
probe-present-stand-in.txt the probe against stand-in windows (a PowerShell process; -ProcessName powershell): a box titled
                           "Sign In", and one with Studio Pro's 11.15 wording; both present, with their recorded UI trees.
                           The real box could NOT be made to appear on the proof copy: Studio Pro keeps the saved
                           version-control sign-in per Windows user, not per remote. Pointing the proof copy at a fresh
                           bare remote (ameristar-remote-b.git) and waiting through an auto-fetch (21:21:10, git.log:
                           "The user credentials has been set: username=proof") showed no box. Remote put back, temp bare deleted.
node-test-full.txt         node --test test/ with SPB-074: 635 tests, 629 pass, 0 fail, 6 skipped.
Absent case, real commit:  SPB-076's hands-off run (spb-076-evidence): commit.mjs on 11.17 looked (no warning printed),
                           then "Studio Pro's connection: Committed successfully. Push succeeded." -> f2b065d on ticket/AOX-1176.
