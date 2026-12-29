import { run, WS, SUITE, AUTHOR, AUTO, wait } from "./r258-lib.mjs"; import path from "node:path"; import fs from "node:fs"; import assert from "node:assert/strict"; import { execFileSync, spawn } from "node:child_process";
const MF="Microflows$Microflow",NF="Microflows$Nanoflow",OWN="Core.SUB_Password_IsLongEnough",A="Main.SUB_SPB258b_Release_Count",N="Main.NACT_SPB258b_Hello",C="Main.SUB_SPB258b_Convert";
await run("07b-convert-save-commit.txt",async(s,w)=>{
  const ps=path.join(WS,".claude/state","poll-stop"),po=path.join(import.meta.dirname,"r258-poll.txt");fs.rmSync(ps,{force:true});const fd=fs.openSync(po,"w");spawn("powershell",["-NoProfile","-File",path.join(import.meta.dirname,"r258-poll.ps1"),"-ProcId",String(s.pid),"-Stop",ps,"-ShotDir",import.meta.dirname],{stdio:["ignore",fd,fd],windowsHide:true}).unref();
  const lisp=async(script)=>{const r=await s.tool("lisp_run_script",{script});if(r.error||/^\s*\(?["'(\\]*error:|\(skipped\)/im.test(r.text))throw new Error(r.text.slice(0,900));return r.text};
  const check=(docs)=>{const r=s.suite("skills/studio-pro-authoring/scripts/check-all.mjs",["--docs",docs],{timeout:600});return r};
  const clean=(docs)=>{const r=check(docs);assert.equal(r.status,0,r.out);return r.out.split("\n").at(-1).match(/"checked":\d+,"clean":\d+,"errors":\d+/)[0]};
  const page=async(p)=>{const [moduleName,pageName]=p.split(".");const r=await s.tool("pg_read_page",{moduleName,pageName},{quiet:true});assert.ok(!r.error&&!/^error/i.test(r.text),r.text.slice(0,400));return r.text};
  for(const p of ["Main.Release_Overview","Main.Placement_Overview","Core.Entry"])await s.step(`reads page ${p}`,async()=>`${(await page(p)).length} characters`);
  const build=async(spec,label)=>{const dir=path.join(WS,".claude/state/mf-"+label),f=dir+".json";fs.writeFileSync(f,JSON.stringify(spec));
    let r=s.suite("skills/studio-pro-authoring/scripts/mf-build.mjs",["--spec",f,"--out",dir]);assert.equal(r.status,0,r.out);await lisp(fs.readFileSync(path.join(dir,"create.lisp"),"utf8"));
    r=s.suite("skills/studio-pro-authoring/scripts/mf-build.mjs",["--spec",f,"--update","--out",dir]);assert.equal(r.status,0,r.out);return await lisp(fs.readFileSync(path.join(dir,"update.lisp"),"utf8"))};
  await s.step("makes a microflow on the project's own entity (mf-build.mjs)",async()=>{
    await build({name:"SUB_SPB258b_Release_Count",module:"Main",folder:"SPB258",documentation:"Proof only (SPB-258).",params:[{name:"Minimum",type:"Integer"}],returnType:"Boolean",returnValue:"$Count >= $Minimum",steps:[
      {kind:"retrieve",entity:"Main.Release",xpath:"[IsCurrent = true()]",out:"Releases"},{kind:"count",list:"Releases",out:"Count"},
      {kind:"split",expression:"$Count >= $Minimum",caption:"Enough?",then:[{kind:"log",node:"'SPB258'",text:"{1} releases",args:["toString($Count)"]}],else:[]}]},"a");
    const u=await w.unit(MF,A);assert.ok(u);const k=u.objectCollection.objects.map(o=>(o.action?.$Type??o.$Type).replace("Microflows$",""));return `${k.length} objects: ${k.join(", ")}; ${clean("Microflow:"+A)}`});
  await s.step("makes a nanoflow over the connection",async()=>{
    await lisp(`(create Microflows$Nanoflow Main "SPB258" (let (
  (s (StartEvent)) (d (ExclusiveSplit "Name filled?" "$Name != ''"))
  (hello (ActionActivity (ShowMessageAction (:text "Hello {1}" :arguments ("$Name")))))
  (m (ExclusiveMerge)) (e (EndEvent "$Name != ''")))
 (Nanoflow "NACT_SPB258b_Hello" :returnType "Boolean" :parameters ((MicroflowParameterObject "Name" "String"))
  :objects (s d hello m e)
  :flows ((SequenceFlow (id s) (id d)) (SequenceFlow (id d) (id hello) :caseValue (:enumerationCase "true"))
    (SequenceFlow (id d) (id m) :caseValue (:enumerationCase "false")) (SequenceFlow (id hello) (id m)) (SequenceFlow (id m) (id e))))))`);
    const u=await w.unit(NF,N);assert.ok(u,"not in the model");return `${u.objectCollection.objects.length} objects; ${clean("Nanoflow:"+N)}`});
  const plain=(u)=>JSON.stringify(u); const before=await w.unit(MF,OWN), end=before.objectCollection.objects.find(o=>o.$Type==="Microflows$EndEvent").returnValue;
  const setEnd=async(v)=>{const t=(await s.raw("lisp_run_script",{script:`(read (${MF} ${OWN} :depth 6))`})).text;const id=t.match(/\(EndEvent \(id \\?"(\w+)\\?"\)/)[1];return lisp(`(update ${MF} ${OWN} (set (id "${id}") :returnValue ${JSON.stringify(v)}))`)};
  await s.step("changes one existing flow in a harmless way, clean",async()=>{await setEnd(end+" and true");assert.equal((await w.unit(MF,OWN)).objectCollection.objects.find(o=>o.$Type==="Microflows$EndEvent").returnValue,end+" and true");return clean("Microflow:"+OWN)});
  await s.step("the stop check asks for an error check first, then a wrong change reads as an error",async()=>{await setEnd("$NoSuchVariable");const stop=s.stopHook();const r=check("Microflow:"+OWN);assert.notEqual(r.status,0,r.out);assert.match(r.out,/ERRORS/);return `stop hook: ${/"block"/.test(stop)?"held the session":"said nothing"}; check-all exit ${r.status}: ${r.out.split("\n")[0]}`});
  await s.step("changes it back: the same as before",async()=>{await setEnd(end);assert.equal(plain(await w.unit(MF,OWN)),plain(before));return clean("Microflow:"+OWN)+`; git sees ${s.git("status","--short").split("\n").filter(l=>!/^\?\?/.test(l)).length} changed file(s) that are not new: ${s.git("status","--short","-uno")}`});
  await s.step("changes a page's title and puts it back (pg_patch_page)",async()=>{const p="Main.Release_Overview";const t=await page(p),j=JSON.parse(t.slice(t.indexOf("{"),t.lastIndexOf("}")+1)),pg=j.page??j,was=(pg.title??j.title).translations[0];
    const patch=async(v)=>{const r=await s.tool("pg_patch_page",{moduleName:"Main",pageName:"Release_Overview",patches:[{op:"replace",path:"/title/translations/0",value:v}]});assert.ok(!r.error&&!/error:/i.test(r.text),r.text.slice(0,700));return r.text};
    await patch([was[0],was[1]+" x"]);assert.notEqual(await page(p),t);await patch(was);assert.equal(await page(p),t);return clean("Page:"+p)});
  const conv=(q,k)=>{const r=s.suite("skills/mendix-nanoflows/convert-flow.mjs",["--app-dir",s.dir,q,k],{timeout:600});s.log(r.out.replace(/^/gm,"    "));return r};
  await s.step("converts a microflow to a nanoflow, and back",async()=>{
    await build({name:"SUB_SPB258b_Convert",module:"Main",folder:"SPB258",params:[{name:"Release",type:"Object",entity:"Main.Release"}],returnType:"Boolean",returnValue:"$Release/IsCurrent",steps:[{kind:"log",node:"'SPB258'",text:"{1}",args:["$Release/CompanyCode"]},{kind:"var",name:"Seen",type:"Boolean",value:"$Release != empty"}]},"c");
    clean("Microflow:"+C);const steps=(u)=>u.objectCollection.objects.map(o=>(o.action?.$Type??o.$Type)).sort(),b=steps(await w.unit(MF,C));
    let r=conv(C,"nanoflow");assert.equal(r.status,0,r.out);assert.ok(await w.unit(NF,C));assert.equal(await w.unit(MF,C),null);const one=clean("Nanoflow:"+C);
    r=conv(C,"microflow");assert.equal(r.status,0,r.out);assert.deepEqual(steps(await w.unit(MF,C)),b);return `nanoflow ${one}; microflow again with the same ${b.length} objects, ${clean("Microflow:"+C)}`});
  await s.step("a nanoflow of the project that uses a JavaScript action isn't converted",()=>{const r=conv("Core.NACT_FocusMain","microflow");assert.equal(r.status,1);return "refused"});
  await s.step("whole modules clean, and nothing holds the session",()=>{const c=clean("Main,Core");const stop=s.stopHook();return `${c}; stop hook: ${stop.slice(0,300)||"lets it end"}`});
  await s.step("save-app.ps1",()=>{const r=s.ps(path.join(AUTO,"save-app.ps1"),["-Mpr",s.mpr,"-StateDir",path.join(WS,".claude/state")]);assert.ok([0,2].includes(r.status),r.out);return `exit ${r.status} ${r.out.slice(0,300)}`});
  await s.step("mx-check on the saved app",()=>{const r=s.suite("skills/studio-pro-authoring/scripts/mx-check.mjs",[],{timeout:600});assert.equal(r.status,0,r.out);return r.out.split("\n").at(-1)});
  await s.step("the same check over the connection clears the session's list",async()=>{let stop;for(let i=0;i<3;i++){for(const d of [`${MF} :document ${A}`,`${NF} :document ${N}`,`${MF} :document ${C}`,`${MF} :document ${OWN}`,"Pages$Page :document Main.Release_Overview"])await s.tool("lisp_run_script",{script:`(check-errors :type ${d})`},{quiet:true});stop=s.stopHook();if(!/block/.test(stop))break;await wait(5)}assert.doesNotMatch(stop,/"block"/);return "the stop check lets the session end"});
  const st=s.git("status","--short","--untracked-files=all").split("\n");s.log(`to commit: ${st.length} files: ${st.filter(l=>!/mprcontents/.test(l)).join(", ")}; mprcontents: ${st.filter(l=>/mprcontents/.test(l)).length}`);
  const branch=s.git("symbolic-ref","--short","HEAD"),server=()=>execFileSync("git",["-C",s.remote,"rev-parse",branch],{encoding:"utf8"}).trim();
  const done=s.watch();
  await s.step("vc_commit, let through by the guard",async()=>{const h=s.git("rev-parse","HEAD");const r=await s.tool("execute_handler",{name:"vc_commit",payload:{message:"SPB-258: more proof flows"}});for(let i=0;i<180&&s.git("rev-parse","HEAD")===h;i++)await wait(1);assert.notEqual(s.git("rev-parse","HEAD"),h,r.text);const note=JSON.parse(s.git("notes","--ref=mx_metadata","show","HEAD"));return `${r.text.slice(0,200)}; ${s.git("log","-1","--format=%h %s")}, ${s.git("show","--name-only","--format=","HEAD").split("\n").length} files, note says ${note.ModelerVersion}`});
  await s.step("vc_push, to the bare remote",async()=>{const r=await s.tool("execute_handler",{name:"vc_push",payload:{}});for(let i=0;i<90&&server()!==s.git("rev-parse","HEAD");i++)await wait(1);assert.equal(server(),s.git("rev-parse","HEAD"),r.text);return `${r.text.slice(0,200)}; the remote has ${server().slice(0,8)} on ${branch}`});
  s.log(`Sign In boxes declined: ${done()}; git status after: ${s.git("status","--short")||"clean"}`);
  fs.writeFileSync(ps,"");await wait(2);s.log("windows, as they changed:\n"+fs.readFileSync(po,"utf8"));
});
