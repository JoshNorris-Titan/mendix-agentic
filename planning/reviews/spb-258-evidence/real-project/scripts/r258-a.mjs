import { run, make, LAUNCH, WS, SUITE, AUTHOR } from "./r258-lib.mjs"; import path from "node:path"; import assert from "node:assert/strict";
await run("06-open-and-read.txt",async(s)=>{
  await s.step("which-app: the port serves this copy",()=>{const r=s.suite("skills/studio-pro-authoring/scripts/which-app.mjs",[]);assert.equal(r.status,0,r.out);return r.out});
  await s.step("upgrade.mjs opened",()=>{const r=s.suite("skills/upgrade-studio-pro/scripts/upgrade.mjs",["opened"],{timeout:400});assert.equal(r.status,0,r.out);return r.out});
  await s.step("workspace-doctor",()=>{const r=s.suite("skills/studio-pro-authoring/scripts/workspace-doctor.mjs",[]);s.log(r.out);return "exit "+r.status});
  await s.step("session start",()=>{const r=s.hook("session-start",{hook_event_name:"SessionStart",source:"startup"});return `exit ${r.status}, ${r.out.length} characters`});
  s.log("tools: "+s.names.join(", "));
  await s.step("lists modules",async()=>{const t=(await s.raw("list_modules",{})).text;return `${(t.match(/moduleName/g)??[]).length} modules`});
  const read=async(script)=>{const r=await s.tool("lisp_run_script",{script},{quiet:true});assert.ok(!r.error&&!/^\W*error/i.test(r.text),r.text.slice(0,600));return r.text};
  for(const [t,n] of [["Microflows$Microflow","Main.ASU_App_OnStartup"],["Microflows$Microflow","Core.SUB_Password_IsLongEnough"],["Microflows$Microflow","Core.ACT_TestData_Seed_Releases"],["Microflows$Nanoflow","Core.NACT_FocusMain"],["Microflows$Rule",null],["DomainModels$DomainModel","Main"],["DomainModels$DomainModel","Core"],["Security$ModuleSecurity","Main"],["Settings$ProjectSettings","nil"]])
    await s.step(`reads ${t} ${n??"(finds)"}`,async()=>{const x=await read(n?`(read (${t} ${n} :depth 6))`:`(find-document ${t} Core)`);if(n==="Core.SUB_Password_IsLongEnough"||n==="Core.NACT_FocusMain")s.log(x);return `${x.length} characters`});
  for(const m of ["Main","Core","UnitTesting"])await s.step(`finds the microflows of ${m}`,async()=>{const x=await read(`(find-document Microflows$Microflow ${m})`);return `${(x.match(new RegExp(m+"\\.\\w+","g"))??[]).length} names`});
  for(const p of ["Main.Release_Overview","Core.Entry"])await s.step(`reads page ${p}`,async()=>{const r=await s.raw("pg_read_page",{pageName:p}).catch(e=>({text:e.message,error:true}));assert.ok(!r.error,r.text.slice(0,400));return `${r.text.length} characters`});
  await s.step("check-all, per module",()=>{const r=s.suite("skills/studio-pro-authoring/scripts/check-all.mjs",["--docs","Main,Core,UnitTesting,FeedbackModule"],{timeout:600});s.log(r.out);assert.equal(r.status,0);return "exit 0"});
  await s.step("mx-check on the saved app",()=>{const r=s.suite("skills/studio-pro-authoring/scripts/mx-check.mjs",[],{timeout:600});s.log(r.out);assert.equal(r.status,0)});
  s.log("git status: "+(s.git("status","--short")||"clean"));
});
