import { run, WS, AUTO, SUITE, wait } from "./r258-lib.mjs"; import path from "node:path"; import fs from "node:fs"; const S=import.meta.dirname; const MF="Microflows$Microflow",OWN="Core.SUB_Password_IsLongEnough";
await run("08-second-window-2.txt",async(s,w)=>{let last="";const look=(n)=>{const r=s.ps(path.join(S,"r258-windows.ps1"),["-ProcId",String(s.pid),"-Shot",path.join(S,`r258-win2-${n}.png`)]);const same=r.out===last;last=r.out;s.log(`-- ${n}${same?": as before":"\n"+r.out}`)};
 const save=()=>{const r=s.ps(path.join(AUTO,"save-app.ps1"),["-Mpr",s.mpr,"-StateDir",path.join(WS,".claude/state")]);s.log(`save-app.ps1: exit ${r.status} ${r.out.split("\n")[0].slice(0,160)}`);return r.status};
 const lisp=async(x)=>(await s.tool("lisp_run_script",{script:x},{quiet:true})).text;
 look("opened");
 const dir=path.join(WS,".claude/state/mf-c");await lisp(fs.readFileSync(path.join(dir,"create.lisp"),"utf8").replaceAll("SUB_SPB258_Convert","SUB_SPB258_Convert2"));look("microflow-made");
 const end=(await w.unit(MF,OWN)).objectCollection.objects.find(o=>o.$Type==="Microflows$EndEvent").returnValue;
 const set=async(v)=>{const t=(await s.raw("lisp_run_script",{script:`(read (${MF} ${OWN} :depth 6))`})).text;const id=t.match(/\(EndEvent \(id \\?"(\w+)\\?"\)/)[1];return lisp(`(update ${MF} ${OWN} (set (id "${id}") :returnValue ${JSON.stringify(v)}))`)};
 await set("$NoSuchVariable");await wait(3);look("wrong-change");await set(end);await wait(3);look("put-back");
 const page=async()=>(await s.tool("pg_read_page",{moduleName:"Main",pageName:"Release_Overview"},{quiet:true})).text;const t=await page(),j=JSON.parse(t.slice(t.indexOf("{"),t.lastIndexOf("}")+1)),was=(j.page??j).title.translations[0];look("page-read");
 for(const v of [[was[0],was[1]+" x"],was]){await s.tool("pg_patch_page",{moduleName:"Main",pageName:"Release_Overview",patches:[{op:"replace",path:"/title/translations/0",value:v}]},{quiet:true});await wait(2);look("page-patched "+(v===was?"back":"x"))}
 save();look("saved");
 s.log(await lisp(`(delete-document ${MF} Main.SUB_SPB258_Convert2)`));look("deleted");save();
 for(let i=0;i<4;i++){await wait(20);look("later-"+i)}
 save();
});
