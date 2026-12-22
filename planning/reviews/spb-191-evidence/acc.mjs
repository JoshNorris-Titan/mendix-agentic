import fs from "node:fs";import path from "node:path";import {execFileSync} from "node:child_process";
const {decode,clean}=await import("file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic/skills/studio-pro-authoring/scripts/lib/bson.mjs");
const files=execFileSync("git",["ls-files","mprcontents"]).toString().trim().split("\n");
const roles=(b)=>{const u=clean(decode(b));const o={};if(u.$Type==="Security$ProjectSecurity")for(const r of u.UserRoles)o["userrole "+r.Name]=(r.ModuleRoles||[]).slice().sort().join(",");
 const wr=(x,p)=>{if(Array.isArray(x))return x.forEach((y,i)=>wr(y,p));if(x&&typeof x==="object"){for(const [k,v] of Object.entries(x)){if(/AllowedModuleRoles|AllowedRoles|^ModuleRoles$|AccessRules/.test(k)&&u.$Type!=="Security$ProjectSecurity"&&u.$Type!=="Security$ModuleSecurity"){const l=JSON.stringify(v).match(/"[A-Za-z_]+\.[A-Za-z_]+"/g)||[];o[(u.$Type+" "+(u.Name||"")+" "+(x.Name||"")+" "+k)]=l.sort().join(",")}else wr(v,p)}}};wr(u,"");return o};
let n=0;for(const f of files){if(!fs.existsSync(f))continue;const a=fs.readFileSync(f);let b;try{b=execFileSync("git",["show","HEAD:"+f],{maxBuffer:1e8,stdio:["ignore","pipe","ignore"]})}catch{continue}
 if(a.equals(b))continue;const A=roles(a),B=roles(b);for(const k of new Set([...Object.keys(A),...Object.keys(B)]))if((A[k]||"")!==(B[k]||"")){n++;console.log(k,"\n   before:",B[k],"\n   now:   ",A[k])}}
console.log("differences:",n);
