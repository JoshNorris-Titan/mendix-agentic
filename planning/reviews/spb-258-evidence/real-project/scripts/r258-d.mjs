import { run, WS, AUTO, wait } from "./r258-lib.mjs"; import path from "node:path"; const S=import.meta.dirname;
await run("08-second-window.txt",async(s)=>{const look=(n)=>{const r=s.ps(path.join(S,"r258-windows.ps1"),["-ProcId",String(s.pid),"-Shot",path.join(S,`r258-win-${n}.png`)]);s.log(`-- ${n}\n${r.out}`)};
 const save=()=>{const r=s.ps(path.join(AUTO,"save-app.ps1"),["-Mpr",s.mpr,"-StateDir",path.join(WS,".claude/state")]);s.log(`save-app.ps1: exit ${r.status} ${r.out.split("\n")[0].slice(0,260)}`)};
 look("opened");save();await wait(30);look("after-30s");save();await wait(60);look("after-90s");save();});
