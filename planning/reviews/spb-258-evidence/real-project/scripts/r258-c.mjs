import { run, WS, AUTHOR, AUTO, wait } from "./r258-lib.mjs"; import path from "node:path"; import fs from "node:fs"; import crypto from "node:crypto"; import assert from "node:assert/strict"; import { spawn } from "node:child_process";
await import("file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a8b840d07aa5cf7e6/planning/tools/prove-version/parts/screen.mjs");
await run("09-run-and-unit-tests.txt",async(s)=>{
  s.log(`the app's own database folder before: ${fs.existsSync(path.join(s.dir,"deployment","data"))?"there":"not there"} (${path.join(s.dir,"deployment","data")})`);
  const files=()=>s.git("status","--short").split("\n").filter(Boolean);
  // the copy's own ports, and values made for this run in place of the two private ones a clone doesn't have; never committed
  const port=8261,pw=crypto.randomBytes(9).toString("hex");
  { const u=(await s.model.list("Settings$ProjectSettings"))[0],st=await s.model.get(u.$ID),conf=st.settingsParts.find(x=>x.$Type==="Settings$ConfigurationSettings").configurations.find(c=>c.name==="Default"),set=(propertyName,value)=>({type:"setProperty",unitId:st.$ID,targetId:conf.$ID,propertyName,value});
    s.log(`run configurations: ${st.settingsParts.find(x=>x.$Type==="Settings$ConfigurationSettings").configurations.length}; database type ${conf.databaseType}, address ${conf.databaseUrl?"set":"empty"}`);assert.match(String(conf.databaseType),/hsqldb/i);
    await s.model.ops(st.$ID,[set("runtimePortNumber",port),set("adminPortNumber",port+100),set("applicationRootUrl",`http://localhost:${port}/`)]);
    for(const [c,v] of [["UnitTesting.RemoteApiPassword",pw],["Core.CONST_TestAccountPassword",crypto.randomBytes(9).toString("hex")+"Aa1!"]]){
      const x=(await s.raw("lisp_run_script",{script:"(read (Settings$ProjectSettings nil :depth 8))"})).text.replaceAll('\\"','"'),id=x.match(new RegExp(`\\(ConstantValue \\(id "(\\w+)"\\)[^()]*"${c.replace(".","\\.")}"`))?.[1]??x.match(new RegExp(`ConstantValue \\(id "(\\w+)"\\)(?:(?!ConstantValue)[\\s\\S])*?"${c.replace(".","\\.")}"`))?.[1];
      assert.ok(id,"no constant value in the read for "+c);const r=await s.raw("lisp_run_script",{script:`(update Settings$ProjectSettings nil (set (id "${id}") :sharedOrPrivateValue (SharedValue "${v}")))`});assert.ok(!r.error&&!/error:/i.test(r.text),r.text.replaceAll(v,"<value>").slice(0,500));}
    s.log("whole-app check with the two values there: "+(await s.raw("lisp_run_script",{script:"(check-errors)"})).text.slice(0,200)); }
  const url=`http://localhost:${port}`;
  const answers=async(p)=>{try{return (await fetch(url+p,{signal:AbortSignal.timeout(8000)})).status}catch(e){return e.cause?.code??e.message}};
  assert.equal(await answers("/"),"ECONNREFUSED");
  const stop=path.join(WS,".claude/state",`net-${Date.now()}`),out=stop+".json";spawn(process.execPath,[path.join(import.meta.dirname,"r258-net.mjs"),stop,out],{stdio:"ignore",windowsHide:true}).unref();
  try{
    const up=await s.step("app-run.mjs starts it, and it answers",async()=>{const r=s.suite("skills/studio-pro-authoring/scripts/app-run.mjs",["--wait","unittests"],{timeout:900});s.log(r.out);assert.equal(r.status,0);return `/login.html ${await answers("/login.html")}, /index.html ${await answers("/index.html")}`});
    if(up)await s.step("the project's own unit tests",()=>{s.env.MX_UNITTEST_PASSWORD=pw;const r=s.suite("skills/studio-pro-authoring/scripts/run-unit-tests.mjs",["--url",url],{timeout:1000});delete s.env.MX_UNITTEST_PASSWORD;s.log(r.out);assert.equal(r.status,0);return "exit 0"});
  }finally{
    await s.step("stops the app",async()=>{const r=await s.raw("execute_handler",{name:"mendix_app",payload:{action:"stop"}});for(let i=0;i<60&&(await answers("/"))!=="ECONNREFUSED";i++)await wait(1);assert.equal(await answers("/"),"ECONNREFUSED",r.text);return r.text.slice(0,200)});
    fs.writeFileSync(stop,"");for(let i=0;i<20&&!fs.existsSync(out);i++)await wait(1);s.log("network, looked at every second: "+fs.readFileSync(out,"utf8"));
    s.log(`the app's own database folder after: ${fs.existsSync(path.join(s.dir,"deployment","data"))?fs.readdirSync(path.join(s.dir,"deployment","data")).join(", "):"not there"}`);
    const ch=files();s.log(`files the start changed: ${ch.length}; by folder: ${JSON.stringify(ch.reduce((o,l)=>{const k=l.slice(3).replace(/"/g,"").split("/")[0];o[k]=(o[k]??0)+1;return o},{}))}`);
  }
});
