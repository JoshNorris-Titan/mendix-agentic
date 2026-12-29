import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import crypto from "node:crypto";
import { Session, SUITE, wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/session.mjs"; import { Writer } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/writer.mjs"; import { fresh } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/parts/everyday.mjs";
const v=process.argv[2], s=new Session(v), f=path.join(s.ws,"baseline.json"); if(fs.existsSync(f)) throw new Error("earlier run left a baseline");
const out="C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/spb-292/live-review-"+v+".txt"; fs.writeFileSync(out,""); const say=(m)=>{console.log(m);fs.appendFileSync(out,m+"\n");};
const base=s.baseline(); s.log=say; fs.writeFileSync(f,JSON.stringify(base));
try{ say("Studio Pro "+v+", opened in "+await s.open()+" s"); const w=new Writer(s), T="MyFirstModule.SUB_Order_Target";
 const under=async(name,id)=>s.model.req("POST","/model/units",{unitJson:{ ...(await fresh(s,w,T)), name },containerId:id});
 const folder=async(name,id)=>{const r=await s.model.req("POST","/model/units",{unitJson:{$ID:crypto.randomUUID(),$Type:"Projects$Folder",name},containerId:id}); const u=(await s.model.list("Projects$Folder")).filter((x)=>x.name===name).at(-1); return u?.$ID??r.$ID;};
 const adm=await s.model.moduleId("Administration"), mine=await s.model.moduleId("MyFirstModule"), fb=await s.model.moduleId("FeedbackModule");
 const noise=await folder("AAA_Noise",adm); for(let i=10;i<40;i++) await under("MF_Twin_"+i,noise);
 await under("MF_Twin",fb); const ex=await folder("Exports",mine); await under("MF_Twin",ex); await folder("MF_Twin",mine); await folder("MyFirstModule",adm); await wait(8);
 say("made: 30 flows MF_Twin_<n> in Administration/AAA_Noise; MF_Twin at the root of FeedbackModule (Marketplace) and in MyFirstModule/Exports; a folder MF_Twin in MyFirstModule; a folder MyFirstModule in Administration");
 say("error-free ids: "+[noise,ex].join(" "));
 const tool=path.join(SUITE,"skills/mendix-nanoflows/convert-flow.mjs"), go=(n,k,t=tool)=>{const t0=Date.now(),r=s.node(t,["--app-dir",s.dir,n,k],{timeout:600}); say("\n$ convert-flow "+n+" "+k+" (exit "+r.status+", "+Math.round((Date.now()-t0)/1000)+" s)\n"+r.out); return r.status;};
 go("MyFirstModule.MF_Twin","nanoflow"); go("MyFirstModule.NF_Twin","microflow"); go("FeedbackModule.MF_Twin","nanoflow"); go("FeedbackModule.NF_Twin","microflow");
 const all=async()=>(await Promise.all(["Microflows$Microflow","Microflows$Nanoflow"].map((t)=>s.model.list(t)))).flat().map((u)=>u.$ID).sort().join(); const before=await all();
 const src=await s.model.list("Microflows$Microflow"); say("\n"+T+" is called by ACT_Order_Caller:"); go(T,"nanoflow"); say("every flow is as before: "+(before===await all()));
}catch(e){say("FAILED "+e.stack)} finally{ s.close(); say(s.restore(base)); s.portBack(); fs.rmSync(f); fs.rmSync(path.join(s.ws,"suite"),{recursive:true,force:true}); }
