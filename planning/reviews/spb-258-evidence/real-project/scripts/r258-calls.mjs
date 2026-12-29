import { units } from "./r258-bson.mjs"; import fs from "node:fs"; import path from "node:path";
import { DatabaseSync } from "node:sqlite";
const root=process.argv[2],start=process.argv[3]; const us=units(root);
const db=new DatabaseSync(path.join(root,fs.readdirSync(root).find(f=>f.endsWith(".mpr"))),{readOnly:true});const rows=db.prepare("select hex(UnitID) i,hex(ContainerID) c from Unit").all();
const h=(b)=>b.replace("bin:","").toUpperCase();const by=new Map(us.map(u=>[h(u.d.$ID),u]));const par=new Map(rows.map(r=>[r.i,r.c]));
const mod=(i)=>{for(let k=0;k<30&&i;k++){const u=by.get(i);if(u?.d.$Type==="Projects$ModuleImpl")return u.d.Name;i=par.get(i)}};
export const named=new Map();for(const u of us)if(u.d.Name)named.set(`${mod(h(u.d.$ID))}.${u.d.Name}`,u.d);
const walk=(x,f)=>{if(x&&typeof x==="object"){f(x);for(const k in x)walk(x[k],f)}};
if(start){const seen=new Set();(function go(n){if(seen.has(n))return;seen.add(n);const d=named.get(n);if(!d)return;walk(d,(x)=>{const m=x.$Type==="Microflows$MicroflowCall"?x.Microflow:null;if(m)go(m);const t=x.$Type;if(/CallAction$/.test(t??"")&&!/MicroflowCall/.test(t))console.log("  ",n,"uses",t,x.JavaAction??"")})})(start);console.log(start,"reaches",[...seen].join(", "))}
else for(const [n,d] of named)if(/Microflow$|Nanoflow$/.test(d.$Type)&&!/^(Atlas|Feedback|UnitTest|Nanoflow|WebAct|Data)/.test(n)){let c=0;const steps=new Set();walk(d.ObjectCollection,x=>{if(x.$Type==="Microflows$ActionActivity"){c++;steps.add(x.Action?.$Type?.replace("Microflows$",""))}});console.log(d.$Type.replace("Microflows$",""),n,c,[...steps].join(","))}
