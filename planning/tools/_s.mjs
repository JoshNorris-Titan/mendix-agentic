import { copyClient } from "./copy-client.mjs"; const c=copyClient("throwaway-base");
for(let i=0;i<20;i++){try{await c.list("Projects$Module");break}catch{await new Promise(r=>setTimeout(r,3000))}}
const s=(o,n=2500)=>console.log(JSON.stringify(o,(k,v)=>["$UnitID","$BaseTypes","$ID"].includes(k)?undefined:v)?.slice(0,n)+"\n");
const ja=(await c.list("JavaActions$JavaAction")).filter(x=>x.$ModuleName==="UnitTesting");console.log(ja.map(x=>x.$QualifiedName).join(" "));
const a=ja.find(x=>/AssertUsingExpression/.test(x.$QualifiedName)); if(a){const g=await c.get(a.$ID);s({p:g.actionParameters??g.parameters,keys:Object.keys(g)})}
const mfs=(await c.list("Microflows$Microflow")).filter(x=>x.$ModuleName==="UnitTesting");console.log(mfs.map(x=>x.$QualifiedName.split(".")[1]).join(" "));
let found;for(const m of mfs){const g=await c.get(m.$ID);const o=g.objectCollection.objects.find(o=>o.action?.$Type==="Microflows$JavaActionCallAction");if(o&&(!found||/Assert/.test(JSON.stringify(o)))){found=o}}s(found);
for(const n of ["ReportStep","AssertUsingExpression"]){const m=mfs.find(x=>x.$QualifiedName==="UnitTesting."+n);if(m){const g=await c.get(m.$ID);s(g.objectCollection.objects.filter(o=>/Parameter/.test(o.$Type)))}}
const ms=(await c.list("Security$ModuleSecurity")).find(x=>x.$ModuleName==="UnitTesting");s((await c.get(ms.$ID)).moduleRoles);
