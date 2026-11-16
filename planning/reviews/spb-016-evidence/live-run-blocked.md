# SPB-016 live run: blocked (2026-11-16)

- `powershell -File planning\tools\open-app.ps1 -App throwaway` set port 7796 and launched 11.12.6 (pid 29168),
  then timed out: "throwaway's .mpr.lock wasn't rewritten by a running Studio Pro after the launch".
- The window title was "Mendix Studio Pro - Sign In": Studio Pro waits for Josh to sign in before it opens the app.
- Every read on 7796 meanwhile: `ERROR: Backend failed to handle the request. Response code: 400.`
  (`access-rules.mjs plan --entity MyFirstModule.ZZ_AccessItem2 --role MyFirstModule.User --xpath-has "Amount > 0" --member Amount --rights ReadWrite` gave `READ FAILED`, exit 2).
- Studio Pro was closed (Stop-Process 29168; it had not opened the app). Nothing was written.
- To finish: Josh signs in to Studio Pro once, then rerun open-app, the plan above, write the printed call, and `check`.
