// Kills the whole command in phase C while a session's own Git Bash script writes to a file and a shell or the app is running, then --restore.
// Counts without the code under test: Windows' own count for the run's job (own query below), the file the script writes, and Studio Pro's tree.
import { spawn, spawnSync, execFileSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const v=process.argv[2], S=import.meta.dirname, out=path.join(S,"out-killc"), W="C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a732a0079f4008418", cmd=path.join(W,"planning/tools/prove-hands-off.mjs");
const wait=(s)=>new Promise(r=>setTimeout(r,s*1000)), log=(m)=>console.log(`[killc] ${new Date().toISOString().slice(11,19)} ${m}`);
const dir=`C:/Users/josh52/Mendix/throwaway-${v}`, run=path.join(process.env.LOCALAPPDATA,"prove-version",v), g=(d,...a)=>execFileSync("git",["-C",d,...a],{encoding:"utf8"}).trim();
const state=()=>JSON.stringify({head:g(dir,"rev-parse","HEAD"),on:g(dir,"symbolic-ref","HEAD"),dirty:g(dir,"status","--porcelain"),refs:g(dir,"for-each-ref"),remote:g(dir+"-remote.git","for-each-ref"),lock:fs.existsSync(dir+"/Throwaway.mpr.lock")});
const json=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
fs.writeFileSync(path.join(S,"jobcount.ps1"),`param($Name,$Studio)
Add-Type 'using System;using System.Runtime.InteropServices;public class Q{[DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)]public static extern IntPtr OpenJobObject(uint a,bool i,string n);[DllImport("kernel32.dll")]public static extern bool QueryInformationJobObject(IntPtr j,int c,byte[] b,int s,IntPtr r);public static int E(){return Marshal.GetLastWin32Error();}}'
$j=[Q]::OpenJobObject(4,$false,$Name);$e=[Q]::E();$all=@(Get-CimInstance Win32_Process);$n=@{};foreach($p in $all){$n[[int]$p.ProcessId]=$p}
$m=@();$count=-1;if($j -ne [IntPtr]::Zero){$b=New-Object byte[] 65544;$null=[Q]::QueryInformationJobObject($j,1,$b,48,0);$count=[BitConverter]::ToInt32($b,40);$null=[Q]::QueryInformationJobObject($j,3,$b,65544,0);for($i=0;$i -lt [BitConverter]::ToInt32($b,4);$i++){$k=[int][BitConverter]::ToInt64($b,8+8*$i);$m+="$($n[$k].Name) $k"}}
$sp=@();$grow=@([int]$Studio);if($n[[int]$Studio].Name -eq 'studiopro.exe'){$sp+="studiopro.exe $Studio";while($grow){$grow=@($all|?{$_.ParentProcessId -in $grow -and $_.ProcessId -ne 0}|%{$sp+="$($_.Name) $($_.ProcessId)";[int]$_.ProcessId})}}
@{count=$count;error=$e;members=$m;studio=$sp;java=@($all|?{$_.Name -match '^java' -and $_.CommandLine -match 'throwaway-${v.replaceAll(".","\\.")}\\W'}|%{"$($_.Name) $($_.ProcessId)"})}|ConvertTo-Json -Compress`);
let ticket, sp=0; const lockPid=()=>json(dir+"/Throwaway.mpr.lock")?.ProcessId;
const look=()=>{ sp=lockPid()??sp; const r=spawnSync("powershell",["-NoProfile","-ExecutionPolicy","Bypass","-File",path.join(S,"jobcount.ps1"),"Global\\prove-hands-off-"+ticket,String(sp)],{encoding:"utf8"}); try{return JSON.parse(r.stdout)}catch{return {count:"?",members:[],studio:[],java:[],bad:r.stderr}} };
const said=(l)=>`${l.count===-1?`no such job (error ${l.error})`:`${l.count} in the job: ${l.members.join(", ")}`}; Studio Pro's: ${l.studio.length}; the app's java: ${l.java.join(", ")||"none"}`;
const F=path.join(S,"loop-writes.txt").replaceAll("\\","/"), size=()=>{try{return fs.statSync(F).size}catch{return 0}}; fs.rmSync(F,{force:true});
fs.writeFileSync(path.join(S,"loop.sh"),'while true; do date +%s >> "$1"; sleep 1; done\n');
fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out,{recursive:true}); const was=state();
const c=spawn(process.execPath,[cmd,v,"--out",out],{stdio:["ignore","pipe","pipe"],windowsHide:true}); let code, text="", phaseC=0, planted=false; c.on("exit",x=>{code=x??"killed"});
for(const o of [c.stdout,c.stderr]) o.setEncoding("utf8").on("data",d=>{text+=d;process.stdout.write(d);});
const settings=path.join(run,"hands-off/.claude/settings.json"); let l;
while(code===undefined){ await wait(1); ticket??=json(path.join(run,"hands-off.json"))?.ticket; if(!ticket) continue;
  // each session starts the script, the way one leaves a background command: nohup, its starter gone at once
  if(!planted){ const j=json(settings); if(j){ j.hooks={SessionStart:[{hooks:[{type:"command",command:`nohup bash '${S.replaceAll("\\","/")}/loop.sh' '${F}' >/dev/null 2>&1 &`}]}]}; fs.writeFileSync(settings,JSON.stringify(j)); planted=true; log("the sessions will each leave a Git Bash script running"); } }
  if(!phaseC&&/phase C: started/.test(text)){phaseC=Date.now();log(`phase C began; the script had written ${size()} bytes`);} if(!phaseC) continue;
  const before=size(); l=look(); await wait(2.5); const busy=l.members.filter(x=>/^(bash|powershell|node)/.test(x)).length; if(size()>before&&l.members.some(x=>/^claude/.test(x))&&(l.java.length||(Date.now()-phaseC>480000&&busy))) break; }
if(code!==undefined){log(`it ended before there was a moment to kill it (exit ${code}); script bytes ${size()}`);process.exit(1);}
log(`the script is writing (${size()} bytes). ${said(l)}`); log(`killing the command ${c.pid}`); const killed=Date.now(); process.kill(c.pid,"SIGKILL"); while(code===undefined) await wait(0.2);
const res=()=>json(path.join(out,`${v}-hands-off.json`)); let r=res(); log(`right after: result ${r.result} (${r.stopped}); approved ${r.approved}`);
for(let i=0;i<4;i++){const a=size();await wait(i?18:6);log(`${Math.round((Date.now()-killed)/1000)} s after: ${said(look())}; the script wrote ${size()-a} bytes since the last look`);}
const x=spawnSync(process.execPath,[cmd,v,"--restore","--out",out],{encoding:"utf8"}); log(`--restore exit ${x.status}: ${x.stdout}${x.stderr}`);
const a=size(); await wait(5); r=res(); log(`result ${r.result}; stopped: ${r.stopped}; approved ${r.approved}; minutes ${r.minutes} (killed ${Math.round((killed-Date.parse(r.started))/6000)/10} in); restored: ${r.restored}`);
log(`at the end: ${said(look())}; the script wrote ${size()-a} bytes in 5 s`); log(`app, branches and remote exactly as before: ${state()===was}`); log(`left in the run's folder: ${fs.readdirSync(run).join(", ")}`);
