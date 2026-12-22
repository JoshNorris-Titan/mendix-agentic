import {pathToFileURL} from "node:url";
const {readToken}=await import(pathToFileURL(process.argv[2]).href);const tok=readToken();
const D="https://deploy.mendix.com/api",V4="https://cloud.home.mendix.com/api/v4",P="https://projects-api.home.mendix.com/v2",Z="00000000-0000-0000-0000-000000000000";
const red=s=>String(s).split(tok).join("<token>");
async function g(url){try{const r=await fetch(url,{headers:{Authorization:`MxToken ${tok}`,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(25000)});const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{s:r.status,j,t}}catch(e){return{s:"ERR "+e.name,j:null,t:""}}}
const count=j=>Array.isArray(j)?j.length:j&&typeof j==="object"?(Object.entries(j).filter(([,v])=>Array.isArray(v)).map(([k,v])=>`${k}:${v.length}`).join(",")||"object"):"-";
const line=(n,r)=>`  ${n.padEnd(24)} ${r.s} ${r.s===200?count(r.j):red(r.t).replace(/<[^>]+>/g," ").replace(/\s+/g," ").slice(0,130)}`;
const A={"Titan Time":"c7cbf0b1-db95-4c5f-9134-7de738c1c609","Talon":"72b27139-d624-4662-83b2-ad8277b7d355","Ameristar":"ae288f97-16f5-433b-99b5-b6da3e84440e","WebCoQuote":"55337c84-5e19-42e2-8061-6276db6b05f3","Purchasing":"564811c5-7e5a-49d5-9580-4c461947363f"};
const yest=new Date(Date.now()-864e5).toISOString().slice(0,10);
const v1apps=await g(`${D}/1/apps`);let acct=null;
async function app(n,id){const o=[`== ${n}`];
 const v1=(Array.isArray(v1apps.j)?v1apps.j:[]).find(a=>a.ProjectId===id);
 const R=async(k,u)=>{const r=await g(u);o.push(line(k,r));return r};
 const [pd,,va,ve]=await Promise.all([R("project",`${P}/projects/${id}`),R("members",`${P}/projects/${id}/members`),R("cloud app",`${V4}/apps/${id}`),R("environments v4",`${V4}/apps/${id}/environments`),
  R("repo info",`https://repository.api.mendix.com/v1/repositories/${id}/info`),R("branches",`https://repository.api.mendix.com/v1/repositories/${id}/branches?limit=5`),
  R("webhooks",`https://webhook-portal.home.mendix.com/api/v1/apps/${id}/webhooks`),R("epics statuses",`https://epics-api.mendix.com/v1/projects/${id}/statuses`),R("stories",`https://epics-api.mendix.com/v1/projects/${id}/stories`),
  R("feedback",`https://feedback-api.mendix.com/v2/feedback-items?projectId=${id}&limit=1`),R("pipeline (fake run)",`https://pipeline-portal.home.mendix.com/api/v1/apps/${id}/runs/${Z}/status`)]);
 const a=pd.j?.account?.accountId||pd.j?.accountId;if(a)acct??=a;
 const sub=v1?.AppId||va.j?.subdomain;o.push(`  subdomain known: ${!!sub}; in the token's cloud app list: ${!!v1}; plan/licence: ${va.j?.plan??va.j?.licenseType??"?"}`);
 if(sub){const envs=await R("environments v1",`${D}/1/apps/${sub}/environments`);await R("packages",`${D}/1/apps/${sub}/packages`);
  const list=Array.isArray(envs.j)?envs.j:[];
  await Promise.all(list.map(async e=>{const m=e.Mode,i=e.EnvironmentId;const b=`${D}/1/apps/${sub}/environments/${encodeURIComponent(m)}`;const q=await Promise.all([g(`${b}/settings`),g(`${b}/tags`),g(`${b}/logs/${yest}`),g(`${D}/v2/apps/${id}/environments/${i}/snapshots?limit=1`),g(`${V4}/apps/${id}/environments/${i}/permissions`)]);
   o.push(`  [${m}] status ${e.Status}`);["settings","tags","logs","backups","permissions"].forEach((k,x)=>o.push("  "+line(k,q[x])));}));}
 return o.join("\n")}
const res=await Promise.all(Object.entries(A).map(([n,i])=>app(n,i)));
console.log("cloud apps v1",v1apps.s,count(v1apps.j));console.log(res.join("\n"));
console.log("== Company-wide");
const W=[["apps v4",`${V4}/apps`],["marketplace","https://marketplace-api.mendix.com/v1/content?limit=1"],["catalog search","https://catalog.mendix.com/rest/search/v5/data?query=order"],["catalog apps","https://catalog.mendix.com/rest/registration/v5/applications"],["audit logs","https://audit-api-prod.datalab.mendix.com/v1/logs?limit=1"],["certificates","https://api.home.mendix.com/v1/certificates?limit=1"]];
if(acct)W.push(["project roles",`${P}/accounts/${acct}/roles`],["company projects",`${P}/accounts/${acct}/projects?limit=1`],["categories",`https://categories-api.home.mendix.com/v1/companies/${acct}/categories`]);else console.log("  no account id found");
console.log((await Promise.all(W.map(async([k,u])=>line(k,await g(u))))).join("\n"));
