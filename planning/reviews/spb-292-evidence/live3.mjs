import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import crypto from "node:crypto";
import { Session, SUITE, wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/session.mjs"; import { Writer } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/writer.mjs"; import { fresh } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/parts/everyday.mjs";
const v=process.argv[2], s=new Session(v), f=path.join(s.ws,"baseline.json"); if(fs.existsSync(f)) throw new Error("earlier run left a baseline");
const out="C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/spb-292/live-review2-"+v+".txt"; fs.writeFileSync(out,""); const say=(m)=>{console.log(m);fs.appendFileSync(out,m+"\n");};
const base=s.baseline(); s.log=say; fs.writeFileSync(f,JSON.stringify(base));
try{ say("Studio Pro "+v+", opened in "+await s.open()+" s"); const w=new Writer(s), T="MyFirstModule.SUB_Order_Target";
 const mk=async(name,mod)=>s.model.create({ ...(await fresh(s,w,T)), name },mod); for(let i=10;i<70;i++) await mk("MF_Fill_"+i,"MyFirstModule"); await mk("ZZ_Twin","MyFirstModule"); await wait(8);
 const go=(n,k)=>{const t0=Date.now(),r=s.node(path.join(SUITE,"skills/mendix-nanoflows/convert-flow.mjs"),["--app-dir",s.dir,n,k],{timeout:600}); say("\n$ convert-flow "+n+" "+k+" (exit "+r.status+", "+Math.round((Date.now()-t0)/1000)+" s)\n"+r.out); return r.status;};
 const scroll=(x=[])=>say("\n"+s.ps("C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/spb-292/scroll.ps1",["-Mpr",s.mpr,"-Scripts",path.join(SUITE,"skills/autonomous/scripts"),...x]).out);
 say("60 flows MF_Fill_<n> and ZZ_Twin made in MyFirstModule"); go(T,"nanoflow"); go(T,"nanoflow"); go("MyFirstModule.SUB_Number_Double","nanoflow");
 scroll(); go("MyFirstModule.ZZ_Twin","nanoflow"); scroll(); go("MyFirstModule.ZZ_Twin","microflow");
}catch(e){say("FAILED "+e.stack)} finally{ s.close(); say(s.restore(base)); s.portBack(); fs.rmSync(f); fs.rmSync(path.join(s.ws,"suite"),{recursive:true,force:true}); }
