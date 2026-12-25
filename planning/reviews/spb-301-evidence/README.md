# SPB-301 evidence (studio-box-2, the version test apps, 2026-12-25)

`probe.mjs <version> <steps>` opens the test app, runs the steps (`p*.mjs`, through `ui-step.ps1`), closes it and puts it back; output `<steps>-<version>.txt`.
p1 to p3 are 11.17.0 only and the first tries; p4 and p5 are the probes on 11.12.6, 11.15.0 and 11.17.0 (p4 also on 11.12.2). On 11.17.0 and 11.12.6 p4 ran with the
old save-app.ps1, on 11.15.0 and 11.12.2 with the new one. p6 is the fixed save-app.ps1 and close-app.ps1; p7 vc_commit before the fix and an app with errors;
p8 the bytes on disk; p9 vc_commit refused, saved, committed (`p9-before-timeout-fix`: the time limit came as an error answer and wasn't recognised); p10 11.12.2 after the fix.
"asks" = what Version Control > Commit asks (cancelled). `oops-11.12.2.png`, `oops-11.12.2-log-end.txt`: 11.12.2's own error after its Sign In box was cancelled (no sign-in saved).
`tests-affected.txt` (563 pass), `tests-last-changes.txt` (136 pass).
