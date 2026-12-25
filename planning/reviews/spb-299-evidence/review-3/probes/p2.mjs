import * as h from "./h.mjs"; const {run,recorded,start,writes,JS,JV,newJs,java,outside,setAside,rewritten,fs,path,FLOW,refusing,count,onRemote}=h;
const P=(n,r)=>console.log(`-- ${n} exit ${r.status}\n${r.out.trim().split("\n").map(l=>"   "+l.slice(0,330)).join("\n")}`);
const only=process.argv.slice(2),S={
A(){ // the erased edit, end to end
 const a=run();const js=newJs("Near","return 1;");a.put(JS("Near"),js);a.g("commit","-qam","current");a.g("push","-q","origin","HEAD");
 a.unit(FLOW,{$Type:"Microflows$Microflow",Name:"SUB_New"});a.put(JS("Near"),outside(js,"const LIMIT = 5;"));
 P("review",a.script("gate-result.mjs","code-reviewer","green"));recorded(a,()=>{a.put(JS("Near"),js)});
 a.env.MENDIX_AUTONOMOUS_RUN="T-1";P("set-aside after the start",a.script("set-aside.mjs"));delete a.env.MENDIX_AUTONOMOUS_RUN;
 P("qa",a.script("gate-result.mjs","qa-tester","green"));P("commit",a.script("commit.mjs","--via","git"));
 P("review again",a.script("gate-result.mjs","code-reviewer","green"));P("commit",a.script("commit.mjs","--via","git"));console.log(a.g("show","--stat","--format=%s","HEAD"));},
B(){ // stale copies: failed commit after put back, park, restart, no start of the app this time
 const a=run();const st=".claude/state/autonomous/tickets/T-1.json";a.w(st,JSON.stringify({ticket:"T-1",checkout:a.dir,restore:a.g("rev-parse","main"),branch:"ticket/T-1",side:[]}));
 a.unit(FLOW,{$Type:"Microflows$Microflow",Name:"SUB_New"});const plan0=fs.readFileSync(path.join(a.ws,"work/plans/T-1.md"),"utf8");start(a,"return 42;");a.green();refusing(a);P("commit",a.script("commit.mjs","--via","git"));
 P("park",a.script("park.mjs","--step","the commit","--why","push failed"));P("park again",a.script("park.mjs","--step","the commit","--why","push failed"));
 console.log("plan:",fs.readFileSync(path.join(a.ws,"work/plans/T-1.md"),"utf8"));
 console.log(a.g("for-each-ref","refs/mendix-agentic"));
 fs.rmSync(path.join(a.g("remote","get-url","origin"),"hooks/pre-receive"));
 P("start again",a.script("start.mjs","T-1","--restart"));a.g("switch","-c","ticket/T-1");a.unit(FLOW,{$Type:"Microflows$Microflow",Name:"SUB_New2"});
 fs.writeFileSync(path.join(a.ws,"work/plans/T-1.md"),plan0);
 a.green();P("commit, app never started",a.script("commit.mjs","--via","git"));},
C(){ // failed push, then a fix, QA again, second commit
 const a=h.ticketRun();a.green();const open=refusing(a);P("commit",a.script("commit.mjs","--via","git"));open();
 a.put(JS("Mine"),newJs("Mine","return 43;"));P("commit w/o QA",a.script("commit.mjs","--via","git"));a.green();P("commit",a.script("commit.mjs","--via","git"));console.log(count(a),onRemote(a)===a.g("rev-parse","HEAD"));
 P("once more",a.script("commit.mjs","--via","git"));},
D(){ // damaged / odd commit record
 for(const x of ["{","null","[]","{\"parent\":5}","{\"sha\":null}"]){const a=h.ticketRun();a.green();const open=refusing(a);a.script("commit.mjs","--via","git");open();fs.writeFileSync(a.made,x);P("damaged "+x,a.script("commit.mjs","--via","git"));if(x==="{"){P("park?","" ||{status:0,out:""});}}},
E(){ // renamed action end to end
 const a=run();a.unit(h.JAVA,{$Type:"JavaActions$JavaAction",Name:"CheckAll",Documentation:""});
 recorded(a,()=>{fs.rmSync(path.join(a.dir,JV("Check")));a.put(JV("CheckAll"),java("CheckAll","return true;"));});a.green();P("commit",a.script("commit.mjs","--via","git"));console.log(a.g("show","--name-status","--format=","HEAD"));console.log(a.g("ls-files","javasource"));},
F(){ // from main; the push fails; rerun
 const a=run();a.g("switch","-q","main");a.g("branch","-D","ticket/T-1");a.unit(FLOW,{$Type:"Microflows$Microflow",Name:"SUB_New"});start(a);a.green();const open=refusing(a);P("commit",a.script("commit.mjs","--via","git"));open();P("rerun",a.script("commit.mjs","--via","git"));console.log(count(a));},
G(){ // killed start + new file, full commit
 const a=run();a.unit(FLOW,{$Type:"Microflows$Microflow",Name:"SUB_New"});h.starting(a.checkout,a.record);a.put(JS("Fresh"),newJs("Fresh","return 1;"));a.green();P("commit",a.script("commit.mjs","--via","git"));console.log(a.g("show","--name-status","--format=","HEAD"));}
};for(const k of only.length?only:Object.keys(S)){console.log("\n######",k);S[k]();}
