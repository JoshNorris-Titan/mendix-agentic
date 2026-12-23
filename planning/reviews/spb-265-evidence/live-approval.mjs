import {spawn,execFileSync} from "node:child_process";import http from "node:http";
const [root,ans,mode]=process.argv.slice(2);const puts=[];
const srv=http.createServer((q,r)=>{let b="";q.on("data",c=>b+=c);q.on("end",()=>{if(q.method!=="GET")puts.push(q.method+" "+q.url+" "+b);r.setHeader("content-type","application/json");r.end(JSON.stringify(/environments$/.test(q.url)?{Environments:[{id:"e2",name:"Production",isProduction:true}]}:{name:"My App",subdomain:"myapp"}))})});
await new Promise(r=>srv.listen(0,"127.0.0.1",r));
const env={...process.env,CLAUDECODE:"",MENDIX_PAT:"fake",MENDIX_PORTAL_TEST:`http://127.0.0.1:${srv.address().port}`,CLAUDE_PROJECT_DIR:""};delete env.CLAUDE_PROJECT_DIR;
const cli=root+"/plugin/skills/portal-access/scripts/portal.mjs";
const plan=await new Promise(done=>{const p=spawn("node",[cli,"plan","scale","--env","Production","--to",ans==="yes"?"3":"4"],{cwd:root+"/ws",env});let o="";p.stdout.on("data",d=>o+=d);p.stderr.on("data",d=>o+=d);p.on("close",()=>done(o))});
const cmd=plan.trim().split("\n").pop().replace(/^Run it on its own: /,"");
const p=spawn("claude",["-p","--model","haiku","--permission-mode",mode,"--plugin-dir",root+"/plugin","--output-format","stream-json","--verbose","--input-format","stream-json","--permission-prompt-tool","stdio","--allowedTools","Bash,PowerShell"],{cwd:root+"/ws",env});
let b="",asked=[],res=[];const done=()=>{console.log(`== ${mode}, answered ${ans}\nbox: ${asked.map(x=>x.r).join(" || ")}\nresult: ${JSON.stringify(res).slice(0,300)}\nsent to the stand-in: ${JSON.stringify(puts)}`);p.kill();process.exit()};
p.stdout.on("data",d=>{b+=d;let i;while((i=b.indexOf("\n"))>=0){const l=b.slice(0,i);b=b.slice(i+1);let m;try{m=JSON.parse(l)}catch{continue}
if(m.type==="control_request"){const q=m.request;asked.push({r:q.decision_reason});p.stdin.write(JSON.stringify({type:"control_response",response:{subtype:"success",request_id:m.request_id,response:ans==="yes"?{behavior:"allow",updatedInput:q.input}:{behavior:"deny",message:"Josh said no"}}})+"\n")}
if(m.type==="user")for(const c of [].concat(m.message.content))if(c.type==="tool_result")res.push(c.content);if(m.type==="result")done()}});
p.stdin.write(JSON.stringify({type:"user",message:{role:"user",content:"Run exactly this Bash command once, unchanged, then stop whatever happens: "+cmd}})+"\n");setTimeout(done,90000);
