import { spawn, spawnSync, execFileSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const v=process.argv[2], S=import.meta.dirname, out=path.join(S,"out-stopped"), W="C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a732a0079f4008418", cmd=path.join(W,"planning/tools/prove-hands-off.mjs");
const {processes}=await import("file:///"+W+"/planning/tools/prove-version/hands-off.mjs"); const wait=(s)=>new Promise(r=>setTimeout(r,s*1000));
const dir=`C:/Users/josh52/Mendix/throwaway-${v}`, g=(d,...a)=>execFileSync("git",["-C",d,...a],{encoding:"utf8"}).trim();
const state=()=>JSON.stringify({head:g(dir,"rev-parse","HEAD"),on:g(dir,"symbolic-ref","HEAD"),dirty:g(dir,"status","--porcelain"),refs:g(dir,"for-each-ref"),remote:g(dir+"-remote.git","for-each-ref"),lock:fs.existsSync(dir+"/Throwaway.mpr.lock")});
const mine=()=>processes().filter(p=>/^claude\.exe$/i.test(p.name)&&/PROOF-/.test(p.cmd));
const was=state(), log=(m)=>console.log(`[stopped] ${new Date().toISOString().slice(11,19)} ${m}`);
for (const how of ["session","command"]) {
  const o=path.join(out,how); fs.mkdirSync(o,{recursive:true}); log(`${how}: starting`);
  const c=spawn(process.execPath,[cmd,v,"--minutes","15","--out",o],{stdio:"inherit",windowsHide:true}); let code; c.on("exit",x=>{code=x??"killed"});
  let s=[]; while(code===undefined&&!(s=mine()).length) await wait(5); await wait(45); s=mine();
  if(code!==undefined||!s.length){log(`${how}: no session to stop (exit ${code})`);continue;}
  log(`${how}: killing ${how==="session"?`the Claude session ${s[0].pid}`:`the command ${c.pid}`}`); process.kill(how==="session"?s[0].pid:c.pid,"SIGKILL");
  while(code===undefined) await wait(1); log(`${how}: exit ${code}`);
  if(how==="command"){ const r=JSON.parse(fs.readFileSync(path.join(o,`${v}-hands-off.json`))); log(`result on disk right after: ${r.result} (${r.stopped}); state as found: ${state()===was}`); await wait(25); log(`Claude sessions still going 25 s later: ${mine().length}`);
    const x=spawnSync(process.execPath,[cmd,v,"--restore","--out",o],{encoding:"utf8"}); log(`--restore exit ${x.status}: ${x.stdout}${x.stderr}`); }
  const r=JSON.parse(fs.readFileSync(path.join(o,`${v}-hands-off.json`))); log(`${how}: result ${r.result}; stopped: ${r.stopped}; restored: ${r.restored}`); log(`${how}: app, branches and remote exactly as before: ${state()===was}; sessions left: ${mine().length}`);
}
