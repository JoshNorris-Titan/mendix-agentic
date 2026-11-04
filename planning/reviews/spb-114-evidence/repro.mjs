// node repro.mjs <port> <prefix> <count> [gapMs] [checkAfterEach=1]
const [port,prefix,count,gap="0",check="1"]=process.argv.slice(2);
const url=`http://localhost:${port}/mcp`;let s,id=1;
async function rpc(m,p,n,to=45000){const r=await fetch(url,{method:"POST",signal:AbortSignal.timeout(to),headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream",...(s&&{"Mcp-Session-Id":s})},body:JSON.stringify({jsonrpc:"2.0",method:m,...(p&&{params:p}),...(!n&&{id:id++})})});s=r.headers.get("mcp-session-id")??s;if(n)return;const t=await r.text();return t.includes("data:")?JSON.parse(t.split("\n").filter(l=>l.startsWith("data:")).map(l=>l.slice(5)).pop()):JSON.parse(t);}
const call=async(name,args)=>{const t0=Date.now();try{const r=await rpc("tools/call",{name,arguments:args});const txt=(r.result?.content??[]).map(c=>c.text).join(" ").slice(0,140);console.log(new Date().toISOString(),name,JSON.stringify(args),`${Date.now()-t0}ms`,r.result?.isError?"ERROR":"ok",txt);return true}catch(e){console.log(new Date().toISOString(),name,JSON.stringify(args),`${Date.now()-t0}ms`,"FAIL",e.name,e.message);return false}};
await rpc("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"spb114",version:"1"}});await rpc("notifications/initialized",undefined,true);
for(let i=1;i<=+count;i++){
  if(!await call("ped_create_module",{moduleName:`${prefix}${i}`})) process.exit(2);
  if(+gap) await new Promise(r=>setTimeout(r,+gap));
  if(check==="1" && !await call("list_modules",{})) process.exit(3);
}
await call("list_modules",{});
