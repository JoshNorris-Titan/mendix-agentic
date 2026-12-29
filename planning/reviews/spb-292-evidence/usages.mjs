import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import crypto from "node:crypto";
import { Session, SUITE, wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/session.mjs"; import { Writer } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/writer.mjs"; import { fresh } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/parts/everyday.mjs";
const v=process.argv[2], s=new Session(v), f=path.join(s.ws,"baseline.json"); if(fs.existsSync(f)) throw new Error("earlier run left a baseline");
const out="C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/spb-292/usages-"+v+".txt"; fs.writeFileSync(out,""); const say=(m)=>{console.log(m);fs.appendFileSync(out,m+"\n");};
const base=s.baseline(); s.log=say; fs.writeFileSync(f,JSON.stringify(base));
try{ say("Studio Pro "+v+", opened in "+await s.open()+" s"); const w=new Writer(s), T="MyFirstModule.SUB_Order_Target";
 const tool=path.join(SUITE,"skills/mendix-nanoflows/convert-flow.mjs"); await wait(5);
 const ids=async()=>(await Promise.all(["Microflows$Microflow","Microflows$Nanoflow"].map((t)=>s.model.list(t)))).flat().map((u)=>u.$ID).sort().join(); const before=await ids();
 const t0=Date.now(),r=s.node(tool,["--app-dir",s.dir,T,"nanoflow"],{timeout:600}); say("$ convert-flow "+T+" nanoflow, which ACT_Order_Caller calls (exit "+r.status+", "+Math.round((Date.now()-t0)/1000)+" s)\n"+r.out); say("every flow is as before: "+(before===await ids()));
}catch(e){say("FAILED "+e.stack)} finally{ s.close(); say(s.restore(base)); s.portBack(); fs.rmSync(f); fs.rmSync(path.join(s.ws,"suite"),{recursive:true,force:true}); }
