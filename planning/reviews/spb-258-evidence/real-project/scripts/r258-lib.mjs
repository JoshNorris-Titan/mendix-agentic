// SPB-258: the proof copy of a real project, driven with the suite's own scripts and hooks as a session would.
import fs from "node:fs"; import path from "node:path"; import { spawn, execFileSync } from "node:child_process";
const WT="C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a8b840d07aa5cf7e6";
const imp=(p)=>import("file:///"+WT+"/"+p);
export const { Session, SUITE, AUTO, AUTHOR, wait, heldBy }=await imp("planning/tools/prove-version/session.mjs");
export const { Writer }=await imp("planning/tools/prove-version/writer.mjs");
const { readModelToken }=await imp("plugins/mendix-agentic/lib/model-token.mjs");
export const EV="C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/planning/reviews/spb-258-evidence/real-project";
export const WS="C:\\Users\\josh52\\Mendix\\talon-1118-proof", APP="talon-1118-proof", MPR=path.join(WS,"main","Talon Scheduler.mpr"), REMOTE=WS+"-remote.git";
export const LAUNCH=path.join(SUITE,"skills/open-studio-pro/scripts/open-studio-pro.ps1");
export function make(file){
  const s=Object.create(Session.prototype); const out=path.join(EV,file); fs.writeFileSync(out,"");
  s.log=(m)=>{const l=String(m).replaceAll("\r","");console.log(l);fs.appendFileSync(out,l+"\n")};
  Object.assign(s,{version:"11.18.0",broken:null,app:APP,faked:0,entry:{port:7861,modelPort:8861},dir:path.dirname(MPR),remote:REMOTE,mpr:MPR,port:7861,mx:"C:/Program Files/Mendix/11.18.0/modeler/mx.exe",ws:WS,warnings:[]});
  s.env={...process.env,CLAUDE_PROJECT_DIR:WS,MENDIX_WORKSPACE:WS}; delete s.env.MENDIX_AUTONOMOUS_RUN;
  s.client=()=>{const {port,token}=readModelToken(APP);const req=async(m,p,b)=>{const r=await fetch(`http://127.0.0.1:${port}${p}`,{method:m,headers:{"content-type":"application/json",Authorization:`Bearer ${token}`},body:b&&JSON.stringify(b),signal:AbortSignal.timeout(120000)});const t=await r.text();if(!r.ok)throw new Error(`${m} ${p} -> ${r.status} ${t.slice(0,400)}`);try{return JSON.parse(t)}catch{return t}};
    return {list:(t)=>req("GET",`/model/units?documentType=${encodeURIComponent(t)}`),get:(id)=>req("GET",`/model/unit/by-id/${id}`),ops:async(id,operations)=>{const contextId=crypto.randomUUID();await req("POST","/model/operations",{contextId,operations});await req("PUT",`/model/unit/by-id/${id}`,{contextId})}}};
  s.openIt=async()=>{const t=Date.now(),r=await s.opening(LAUNCH,["-Workspace",WS]);s.log(r.out.replace(/token=\S+/g,"token=<hidden>"));if(r.status!==0)throw new Error("launch exit "+r.status);s.meant=false;s.pid=heldBy(MPR+".lock");s.log(`opened in ${Math.round((Date.now()-t)/1000)} s, pid ${s.pid}`);await s.connect();s.model=s.client()};
  s.watch=()=>{const stop=path.join(WS,".claude/state",`stop-${Date.now()}`),o=stop+".txt",fd=fs.openSync(o,"w");const c=spawn("powershell",["-NoProfile","-File",path.join(import.meta.dirname,"r258-decline.ps1"),"-Mpr",MPR,"-Stop",stop],{stdio:["ignore",fd,fd],windowsHide:true});c.unref();fs.closeSync(fd);return()=>{fs.writeFileSync(stop,"");const t=fs.readFileSync(o,"utf8");if(/REFUSED|isn't open/.test(t))s.log("watcher: "+t);return (t.match(/declined a Sign In box/g)??[]).length}};
  // the suite's own close, as a session has it
  s.closeIt=()=>{const r=s.ps(path.join(AUTO,"close-app.ps1"),[],300);s.log(`close-app.ps1: exit ${r.status} ${r.out}`);s.log(`still open: ${s.isOpen()}`);return r.status===0&&!s.isOpen()};
  const hook=(name,event)=>s.node(path.join(SUITE,"hooks",name+".mjs"),[],{input:JSON.stringify({session_id:"spb-258-real-project",cwd:WS,...event})});
  s.hook=hook;
  // one connection call with the hooks a session has around it
  s.tool=async(name,args,{quiet=false}={})=>{const e={tool_name:"mcp__mendix__"+name,tool_input:args,tool_use_id:`${name}-${Date.now()}`};
    const pre=[...(name==="execute_handler"?["guard-handlers"]:[]),"pre-write"];const notes=[];
    for(const h of pre){const r=hook(h,{hook_event_name:"PreToolUse",...e});if(/"deny"/.test(r.out))throw new Error(`${h} refused: ${r.out}`);if(r.out)notes.push(`${h}: ${r.out}`)}
    const r=await s.raw(name,args).catch(x=>({text:x.message,error:true}));
    for(const h of [...(name==="execute_handler"?["after-vc"]:[]),"after-tool",...(/patch_page|lisp/.test(name)?["after-page-write"]:[])]){const p=hook(h,{hook_event_name:r.error?"PostToolUseFailure":"PostToolUse",...e,...(r.error?{error:r.text}:{tool_response:[{type:"text",text:r.text}]})});if(p.out)notes.push(`${h}: ${p.out}`)}
    if(!quiet)for(const n of notes)s.log("    "+n.slice(0,500));
    return {...r,notes}};
  s.stopHook=()=>hook("error-gate",{hook_event_name:"Stop"}).out;
  s.suite=(rel,args,o)=>{const r=s.node(path.join(SUITE,rel),args,o);return r};
  s.results=[];s.step=async(name,fn)=>{const t=Date.now();try{const v=await fn();s.results.push([name,"pass"]);s.log(`PASS  ${name} (${Math.round((Date.now()-t)/1000)} s)${v?`: ${v}`:""}`);return v??true}catch(e){s.results.push([name,"FAIL"]);s.log(`FAIL  ${name}: ${e.message.slice(0,1500)}`)}};
  return s;
}
export async function run(file,body){const s=make(file);s.log(`${new Date().toISOString()} suite commit ${execFileSync("git",["-C",WT,"rev-parse","--short","HEAD"],{encoding:"utf8"}).trim()}`);
  try{await s.openIt();await body(s,new Writer(s))}catch(e){s.log("FAIL  "+e.stack.slice(0,1200));process.exitCode=1}
  finally{try{if(s.isOpen())s.closeIt()}catch(e){s.log("close: "+e.message)}
    try{s.portBack()}catch(e){try{const f=path.join(WS,"port-before");s.log("port setting: "+e.message.slice(0,200))}catch{}}
    s.log(s.results.map(r=>r.join(": ")).join("\n"))}}
