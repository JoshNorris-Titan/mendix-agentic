import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import crypto from "node:crypto";
import { Session, SUITE, wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/session.mjs"; import { Writer } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/writer.mjs"; import { fresh } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ae21cdff6aa05f0c0/planning/tools/prove-version/parts/everyday.mjs";
const v=process.argv[2], s=new Session(v), f=path.join(s.ws,"baseline.json"); if(fs.existsSync(f)) throw new Error("earlier run left a baseline");
const out="C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/spb-292/live-"+v+".txt"; fs.writeFileSync(out,""); const say=(m)=>{console.log(m);fs.appendFileSync(out,m+"\n");};
const base=s.baseline(); s.log=say; fs.writeFileSync(f,JSON.stringify(base));
try{ say("Studio Pro "+v+", opened in "+await s.open()+" s"); const w=new Writer(s), T="MyFirstModule.SUB_Order_Target";
 const mk=async(name,mod)=>s.model.create({ ...(await fresh(s,w,T)), name },mod);
 for(let i=10;i<40;i++) await mk("MF_Twin_"+i,"Administration");
 await mk("MF_Twin","Administration"); await mk("MF_Twin2","MyFirstModule"); await mk("MF_Twin","MyFirstModule"); await wait(8);
 const ids=async()=>Object.fromEntries((await Promise.all(["Microflows$Microflow","Microflows$Nanoflow"].map((t)=>s.model.list(t)))).flat().filter((u)=>/Twin/.test(u.name)).map((u)=>[u.$QualifiedName??u.$ModuleName+"."+u.name,u.$ID]));
 const before=await ids(); say("twins made: "+Object.keys(before).length+"; MyFirstModule.MF_Twin id "+before["MyFirstModule.MF_Twin"]);
 const tool=path.join(SUITE,"skills/mendix-nanoflows/convert-flow.mjs"), go=(n,k,t=tool)=>{const t0=Date.now(),r=s.node(t,["--app-dir",s.dir,n,k],{timeout:600}); say("\n$ convert-flow "+n+" "+k+" (exit "+r.status+", "+Math.round((Date.now()-t0)/1000)+" s)\n"+r.out); return r.status;};
 say("unit file there: "+fs.existsSync(path.join(s.dir,"mprcontents",before["MyFirstModule.MF_Twin"].slice(0,2),before["MyFirstModule.MF_Twin"].slice(2,4),before["MyFirstModule.MF_Twin"]+".mxunit")));
 go("MyFirstModule.MF_Twin","nanoflow"); go("MyFirstModule.NF_Twin","microflow"); go("Administration.MF_Twin","nanoflow"); go("Administration.NF_Twin","microflow");
 // a wrong id for the right name: refused
 const ui=path.join(SUITE,"skills/autonomous/scripts/convert-ui.ps1"); const bad=(extra,m)=>{const r=s.ps(ui,["-Mpr",s.mpr,"-Module","MyFirstModule","-Name","MF_Twin","-To","nanoflow","-Modules","System,Administration,MyFirstModule",...extra]); say("\n"+m+" (exit "+r.status+")\n"+r.out.split("\n").slice(0,4).join("\n"));};
 if(v.startsWith("11.17")){ bad(["-DocId",crypto.randomUUID()],"an id no row has"); bad([],"no id"); }
 // the module-row route: a copy of the suite whose search shows nothing
 const copy=path.join(s.ws,"suite"); fs.rmSync(copy,{recursive:true,force:true}); fs.cpSync(SUITE,copy,{recursive:true}); const cu=path.join(copy,"skills/autonomous/scripts/convert-ui.ps1"); const src=fs.readFileSync(cu,"utf8"), n=src.replace("$matched = Set-ExplorerSearch $st.Box $Name $rows","$matched = $false"); if(n===src) throw new Error("no change"); fs.writeFileSync(cu,n);
 say("\nwith the search made to show nothing:"); go("MyFirstModule.MF_Twin","nanoflow",path.join(copy,"skills/mendix-nanoflows/convert-flow.mjs")); 
 const after=await ids(); say("\nflows with another id than before: "+(Object.keys(after).filter((k)=>before[k]!==after[k]).join(", ")||"none")+"; gone: "+(Object.keys(before).filter((k)=>!after[k]).join(", ")||"none"));
}catch(e){say("FAILED "+e.stack)} finally{ s.close(); say(s.restore(base)); s.portBack(); fs.rmSync(f); fs.rmSync(path.join(s.ws,"suite"),{recursive:true,force:true}); }
