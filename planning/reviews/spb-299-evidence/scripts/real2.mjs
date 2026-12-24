// the 50 real files of each version, judged in a scratch clone of the test app
import {execFileSync as x} from "node:child_process";import fs from "node:fs";import os from "node:os";import path from "node:path";import {pathToFileURL as u} from "node:url";
const m=await import(u(process.argv[2]+"/skills/autonomous/scripts/set-aside.mjs"));
for(const v of ["11.12.6","11.17.0"]){const t=fs.mkdtempSync(path.join(os.tmpdir(),"real2-"));x("git",["clone","-q",`C:/Users/josh52/Mendix/throwaway-${v}`,t+"/a"]);
const d=fs.readdirSync(import.meta.dirname+`/ev/ho1-${v}/run-files/autonomous/tickets`).find(n=>n.endsWith("-set-aside"));fs.cpSync(import.meta.dirname+`/ev/ho1-${v}/run-files/autonomous/tickets/${d}`,t+"/a",{recursive:true});
let s=Date.now();const r=await m.rewritten(t+"/a");console.log(v,r.files.length,r.why,JSON.stringify(r.lost),Date.now()-s,"ms");const ch=x("git",["-C",t+"/a","diff","--name-only"],{encoding:"utf8"}).trim().split("\n");
for(const f of ch.filter(f=>!r.files.includes(f)))console.log("  not own:",f,JSON.stringify(m.rewrittenOnly(x("git",["-C",t+"/a","show","HEAD:"+f],{encoding:"latin1"}),fs.readFileSync(t+"/a/"+f,"latin1"))));
fs.rmSync(t,{recursive:true,force:true});}
