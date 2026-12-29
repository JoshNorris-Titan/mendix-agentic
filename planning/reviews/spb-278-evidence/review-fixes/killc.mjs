// kills the whole command while a shell command or the app's run is going in phase C, then --restore; counts EVERY descendant, by its own tree walk
import { spawn, spawnSync, execFileSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const v=process.argv[2], out=path.join(import.meta.dirname,"out-killc"), W="C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a732a0079f4008418", cmd=path.join(W,"planning/tools/prove-hands-off.mjs");
const {processes}=await import("file:///"+W+"/planning/tools/prove-version/hands-off.mjs"); const wait=(s)=>new Promise(r=>setTimeout(r,s*1000));
const dir=`C:/Users/josh52/Mendix/throwaway-${v}`, g=(d,...a)=>execFileSync("git",["-C",d,...a],{encoding:"utf8"}).trim();
const state=()=>JSON.stringify({head:g(dir,"rev-parse","HEAD"),on:g(dir,"symbolic-ref","HEAD"),dirty:g(dir,"status","--porcelain"),refs:g(dir,"for-each-ref"),remote:g(dir+"-remote.git","for-each-ref"),lock:fs.existsSync(dir+"/Throwaway.mpr.lock")});
fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out,{recursive:true});
const was=state(), log=(m)=>console.log(`[killc] ${new Date().toISOString().slice(11,19)} ${m}`), show=(l)=>l.map(p=>`${p.name} ${p.pid}`).join(", ")||"none";
const c=spawn(process.execPath,[cmd,v,"--out",out],{stdio:["ignore","pipe","pipe"],windowsHide:true}); let code, text="", phaseC=0; c.on("exit",x=>{code=x??"killed"});
for(const o of [c.stdout,c.stderr]) o.setEncoding("utf8").on("data",d=>{text+=d;process.stdout.write(d);});
const t00=Date.now(), lock=()=>{try{return JSON.parse(fs.readFileSync(dir+'/Throwaway.mpr.lock','utf8')).ProcessId}catch{return 0}}, seen=new Map(), key=(p)=>p.pid+":"+p.at; let ticket;
const look=()=>{ const l=processes(ticket??""), by=new Map(l.map(p=>[p.pid,p])); let more=true; if(by.get(c.pid)&&code===undefined) seen.set(key(by.get(c.pid)),by.get(c.pid)); while(more){more=false; for(const p of l){ const u=by.get(p.parent); if(!seen.has(key(p))&&((u&&seen.has(key(u))&&u.at<=p.at)||p.run===true||(/^studiopro\.exe$/i.test(p.name)&&p.at>=t00&&p.pid===lock()))){seen.set(key(p),p);more=true;} }} return l.filter(p=>seen.has(key(p))); };
let going=[];
while(code===undefined){ await wait(2); ticket??=(()=>{try{return JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,"prove-version",v,"hands-off.json"))).ticket}catch{}})();
  const l=look(); if(!phaseC&&/phase C: started/.test(text)) phaseC=Date.now(); if(!phaseC) continue;
  const claude=new Set(l.filter(p=>/^claude\.exe$/i.test(p.name)).map(p=>p.pid)), shells=l.filter(p=>/^(bash|powershell)\.exe$/i.test(p.name)&&claude.has(p.parent));
  const deep=l.filter(p=>/run-app|run-unit-tests/.test(p.cmd)&&/^(node|powershell)\.exe$/i.test(p.name)); const java=l.filter(p=>/^java/i.test(p.name)); if((java.length&&shells.length)||(Date.now()-phaseC>600000&&shells.length)){going=l;log(`in phase C, running: ${show([...shells,...deep,...java])}`);break;} }
if(code!==undefined){log(`it ended before there was a moment to kill it (exit ${code})`);process.exit(1);}
log(`killing the command ${c.pid}; ${going.length} of its processes are going: ${show(going)}`); const killed=Date.now(); process.kill(c.pid,"SIGKILL"); while(code===undefined) await wait(0.2);
const res=()=>JSON.parse(fs.readFileSync(path.join(out,`${v}-hands-off.json`))); let r=res(); log(`right after: result ${r.result} (${r.stopped}); still going: ${show(look())}`);
for(let i=0;i<4;i++){await wait(20);log(`${Math.round((Date.now()-killed)/1000)} s after: still going: ${show(look())}`);}
const x=spawnSync(process.execPath,[cmd,v,"--restore","--out",out],{encoding:"utf8"}); log(`--restore exit ${x.status}: ${x.stdout}${x.stderr}`);
await wait(3); r=res(); log(`result ${r.result}; stopped: ${r.stopped}; minutes ${r.minutes} (killed ${Math.round((killed-Date.parse(r.started))/6000)/10} in); restored: ${r.restored}`);
log(`descendants left of ${seen.size} seen in the whole run: ${show(look())}`); log(`app, branches and remote exactly as before: ${state()===was}`);
log(`left in the run's folder: ${fs.readdirSync(path.join(process.env.LOCALAPPDATA,"prove-version",v)).join(", ")}`);
