// node call.mjs <port> lisp <text|@file> | <port> <tool> <json> | <port> br <json steps>
import fs from "node:fs"; import { connect, resultText } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic/lib/mcp-rpc.mjs";
let [port,t,a]=process.argv.slice(2); if(a?.[0]==='@')a=fs.readFileSync(a.slice(1),'utf8'); const {rpc}=await connect(port,{client:"mendix-agentic"});
const go=async(name,args)=>{const r=await rpc("tools/call",{name,arguments:args});return (r.isError?"TOOL ERROR\n":"")+resultText(r)};
if(t==='lisp')console.log(await go('lisp_run_script',{script:a})); else if(t==='br')for(const [n,p] of JSON.parse(a))console.log(`## ${n} ${JSON.stringify(p)}\n`+await go('execute_handler',{name:'mcp_studio-pro-playwright_browser_'+n,payload:p})); else console.log(await go(t,JSON.parse(a||'{}')));
