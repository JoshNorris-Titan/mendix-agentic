import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process"; import { pathToFileURL } from "node:url";
const W="C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ad270313f7b89f1ec/planning/tools/prove-version/", S=import.meta.dirname;
const { Session, wait } = await import(pathToFileURL(W+"session.mjs")), { Writer } = await import(pathToFileURL(W+"writer.mjs"));
const V=process.argv[2] ?? "11.16.0", mode=process.argv[3] ?? "all", s=new Session(V), state=path.join(s.ws,"baseline.json");
if (fs.existsSync(state)) { console.log("a run was left: restore first"); process.exit(2); }
const base=s.baseline(); fs.writeFileSync(state, JSON.stringify(base));
const say=(m)=>console.log(new Date().toISOString().slice(11,21)+" "+m), flag=path.join(S,"held.flag"), MF="Microflows$Microflow", T="MyFirstModule.SUB_Order_Target";
const wrap=()=>{ const raw=s.rpc; s.rpc=async(m,p)=>{ const t=Date.now(), h=setTimeout(()=>fs.writeFileSync(flag,""),5000); let r,e; try{ r=await raw(m,p); return r; }catch(x){ e=x; throw x; } finally{ clearTimeout(h); fs.rmSync(flag,{force:true}); say(`${p?.name??m} ${((Date.now()-t)/1000).toFixed(1)} s ${e?`FAILED ${e.message}`:""} ${JSON.stringify(p?.arguments??"").slice(0,120)}`); } }; };
const step=async(n,f)=>{ const t=Date.now(); try{ const r=await f(); say(`-- ${n} ok ${((Date.now()-t)/1000).toFixed(1)} s ${typeof r==="string"?r.slice(0,150):""}`);}catch(e){ say(`-- ${n} FAIL ${((Date.now()-t)/1000).toFixed(1)} s ${e.message.slice(0,500)}`);} };
const watch=()=>{ const stop=path.join(S,"stop-"+Date.now()), id=JSON.parse(fs.readFileSync(s.mpr+".lock","utf8")).ProcessId, fd=fs.openSync(path.join(S,`watch-${V}-${Date.now()}.txt`),"w"); spawn("powershell",["-NoProfile","-File",path.join(S,"watch.ps1"),"-Id",id,"-Stop",stop,"-Flag",flag,"-Shots",path.join(S,"shots").replace(/\//g,"\\")],{stdio:["ignore",fd,fd],windowsHide:true}).unref(); return ()=>fs.writeFileSync(stop,""); };
const doc=(w,t)=>w.documentation(MF,T,t);
const small=(n)=>({ name:n, module:"ZZ_PV2", returnType:"Boolean", returnValue:"$N > 1", params:[{name:"V",type:"Integer"}], steps:[{kind:"var",name:"N",type:"Integer",value:"$V"},{kind:"log",node:"'ZZ'",text:"hello"}] });
try {
  if (mode==="all") {
    say(`opened ${await s.open()} s`); wrap(); let un=watch(), w=new Writer(s);
    await step("module",()=>w.module("ZZ_PV1")); await step("tag",()=>w.entity("ZZ_PV1","Tag",[["Label","String"]])); await step("item",()=>w.entity("ZZ_PV1","Item",[["Name","String"],["Qty","Integer"]])); await step("role",()=>w.role("ZZ_PV1","Tester")); await step("assoc",()=>w.association("ZZ_PV1","Tag_Item","Tag","Item"));
    await step("doc0",()=>doc(w,"first"));
    for (let i=1;i<=6;i++) { await wait(20); s.disk(); s.git("status","--porcelain"); await step(`idle-doc${i}`,()=>doc(w,`idle ${i}`)); }
    fs.writeFileSync(path.join(S,"tools.json"),JSON.stringify(s.tools,null,1));
    for (const [n,a] of [["layout",{documentType:"Pages$Layout"}],["layout2",{documentTypes:["Pages$Layout"]}],["layout3",{elementTypes:["Pages$Layout"]}]]) await step("schema "+n, async()=>{ const r=await s.call("ped_get_schema",a); fs.writeFileSync(path.join(S,`schema-${n}.txt`),r); return r; });
    for (const [n,c] of [["A",{layoutType:"Responsive",widgets:[{$Type:"Pages$Placeholder",name:"Main"}]}],["B",{content:{$Type:"Pages$WebLayoutContent",layoutType:"Responsive",widgets:[{$Type:"Pages$Placeholder",name:"Main"}]}}]]) await step("layout "+n, async()=>{ const r=await s.call("ped_create_document",{documents:[{documentType:"Pages$Layout",moduleName:"ZZ_PV1",documentName:"ZZ_L"+n,documentContent:{$Type:"Pages$Layout",name:"ZZ_L"+n,...c}}]}); return r+" "+JSON.stringify(await w.unit("Pages$Layout","ZZ_PV1.ZZ_L"+n)).slice(0,900); });
    un(); s.close(); s.restore(base);
  }
  if (mode==="slow") {
    say(`opened ${await s.open()} s`); wrap(); const un=watch(), w=new Writer(s), M="ZZ_PV2", id=JSON.parse(fs.readFileSync(s.mpr+".lock","utf8")).ProcessId;
    const { execFileSync }=await import("node:child_process"); const cap=(mask,pri)=>say("CAP "+execFileSync("powershell",["-NoProfile","-Command",`$all=Get-CimInstance Win32_Process; $ids=@(${id}); do { $n=$ids.Count; $ids=@($ids+@($all|?{$ids -contains $_.ParentProcessId -and $_.CreationDate -gt (Get-Date).AddHours(-1)}|%{$_.ProcessId})|select -Unique) } while($ids.Count -gt $n); foreach($i in $ids){ $q=Get-Process -Id $i -EA SilentlyContinue; if($q){ try{ $q.ProcessorAffinity=${mask}; $q.PriorityClass='${pri}'; "$($q.ProcessName) $i" }catch{} } }`],{encoding:"utf8",windowsHide:true}).replace(/\s+/g," "));
    await step("module",()=>w.module(M)); await step("item",()=>w.entity(M,"Item",[["Name","String"],["Qty","Integer"]]));
    await wait(10); await step("normal doc",()=>doc(w,"normal")); await step("normal flow",()=>w.microflow(small("ZZ_N"),"11.15.0").then((u)=>u.microflowReturnType.$Type));
    const spin=[]; try { cap(1,"Normal");
    for (const n of [2,6,12]) { while(spin.length<n){ const c=spawn(process.execPath,["-e","const e=Date.now()+600000;while(Date.now()<e);"],{stdio:"ignore",windowsHide:true}); spin.push(c); execFileSync("powershell",["-NoProfile","-Command",`(Get-Process -Id ${c.pid}).ProcessorAffinity=1`],{windowsHide:true}); }
      for (let i=1;i<=2;i++) { const a=s.late.length, t=Date.now(); await step(`${n} spinners doc${i}`,()=>doc(w,`s${n} ${i}`)); if(s.late.length>a) say(`LATE ${s.late.slice(a)}; landed, read back ${((Date.now()-t)/1000).toFixed(0)} s after it was sent`); const b=s.late.length, u=Date.now(); await step(`${n} spinners flow${i}`,()=>w.microflow(small(`ZZ_C${n}_${i}`),"11.15.0").then((x)=>x.microflowReturnType.$Type)); if(s.late.length>b) say(`LATE ${s.late.slice(b)}; landed, read back ${((Date.now()-u)/1000).toFixed(0)} s after it was sent`); }
      if (s.late.length>=3) break; } } finally { for(const c of spin) c.kill(); }
    cap(63,"Normal"); await step("after doc",()=>doc(w,"after")); await step("after flow",()=>w.microflow(small("ZZ_Z"),"11.15.0").then((u)=>u.microflowReturnType.$Type));
    un(); s.close(); s.restore(base);
  }
  if (mode==="layout") {
    say(`opened ${await s.open()} s`); wrap(); const w=new Writer(s), M="MyFirstModule";
    const chk=async(tag)=>{ await wait(4); await step(`check ${tag}`,async()=>{ const a=await s.call("ped_check_errors",{filters:{documentType:"Pages$Layout",documentNamePrefix:M+"."}}); const b=await s.call("ped_check_errors",{filters:{documentType:"JavaActions$JavaAction",documentNamePrefix:M+"."}}); say("LAYOUTS "+a.replace(/\s+/g," ").slice(0,900)); say("JAVA "+b.replace(/\s+/g," ").slice(0,300)); await s.settle(w); const x=s.mxCheck(); return JSON.stringify(x); }); };
    fs.writeFileSync(path.join(S,`tools-${V}.json`),JSON.stringify(s.tools,null,1));
    for (const a of [{documentType:"Pages$Layout"},{elementType:"Pages$Layout"},{elementTypes:["Pages$Layout","Pages$WebLayoutContent","Pages$Placeholder"]},{types:["Pages$Layout"]}]) await step("schema "+JSON.stringify(a), async()=>{ const r=await s.call("ped_get_schema",a); fs.writeFileSync(path.join(S,`schema-${V}-${Object.keys(a)[0]}.txt`),r); return r; });
    const mk=(n,c)=>step("layout "+n, async()=>{ const r=await s.call("ped_create_document",{documents:[{documentType:"Pages$Layout",moduleName:M,documentName:"ZZ_L"+n,documentContent:{$Type:"Pages$Layout",name:"ZZ_L"+n,...c}}]}); say("MODEL "+JSON.stringify(await w.unit("Pages$Layout",M+".ZZ_L"+n)).slice(0,1500)); return r; });
    const web=(widgets)=>({content:{$Type:"Pages$WebLayoutContent",layoutType:"Responsive",widgets}});
    await step("java",()=>s.call("ped_create_document",{documents:[{documentType:"JavaActions$JavaAction",moduleName:M,documentName:"ZZ_J",documentContent:{$Type:"JavaActions$JavaAction",name:"ZZ_J"}}]})); await chk("java only");
    await mk("Bare",{}); await chk("bare layout");
    await step("read bare",()=>s.call("ped_read_document",{documentType:"Pages$Layout",documentName:M+".ZZ_LBare",paths:["/"]}));
    for (const [n,p,v] of [["widgets","/content/widgets",{$Type:"Pages$Placeholder",name:"Main"}]]) await step("give Main "+n,async()=>{ const r=await s.call("ped_update_document",{documentType:"Pages$Layout",documentName:M+".ZZ_LBare",operations:[{path:p,operation:{type:"add",value:v}}]}); say("MODEL "+JSON.stringify(await w.unit("Pages$Layout",M+".ZZ_LBare")).slice(0,1500)); return r; });
    await chk("bare, given Main");
    await mk("Full",web([{$Type:"Pages$Placeholder",name:"Main"}])); await chk("layout made with Main");
    s.close(); s.restore(base);
  }
  for (let k=0;k<(mode==="all"?2:0);k++) {
    say(`opened ${await s.open()} s`); wrap(); const un=watch(), w=new Writer(s);
    await step("module",()=>w.module("ZZ_PV2")); await step("item",()=>w.entity("ZZ_PV2","Item",[["Name","String"],["Qty","Integer"]])); await step("tag",()=>w.entity("ZZ_PV2","Tag",[["Label","String"]])); await step("assoc",()=>w.association("ZZ_PV2","Tag_Item","Tag","Item"));
    for (let i=1;i<=4;i++) await step(`flow${i}`,()=>w.microflow(small("ZZ_S"+i),"11.15.0").then((u)=>JSON.stringify(u.microflowReturnType)));
    for (let i=1;i<=3;i++) { await wait(20); await step(`flow-idle${i}`,()=>w.microflow(small("ZZ_I"+i),"11.15.0").then((u)=>u.microflowReturnType.$Type)); }
    un(); s.close(); s.restore(base);
  }
} catch(e) { say("STOPPED "+e.stack); }
finally { try { s.close(); say(s.restore(base)); s.portBack(); fs.rmSync(state); } catch(e) { say("NOT PUT BACK "+e.message); } }
