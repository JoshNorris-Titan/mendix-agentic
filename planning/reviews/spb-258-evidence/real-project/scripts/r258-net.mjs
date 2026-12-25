// every connection of the java programs started from the proof copy's folder: listening, this machine, or outside it
import { execFileSync } from "node:child_process"; import fs from "node:fs"; const [stop,out]=process.argv.slice(2);
const seen={outside:new Set(),inside:new Set(),listen:new Set(),pids:new Set(),looks:0};let pids=[],n=0;
const ps=()=>{try{return JSON.parse(execFileSync("powershell",["-NoProfile","-Command","ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter \"Name like 'java%'\" | Where-Object { $_.CommandLine -like '*talon-1118-proof*' } | ForEach-Object { $_.ProcessId })"],{encoding:"utf8",windowsHide:true}))}catch{return pids}};
while(!fs.existsSync(stop)){if(n++%3===0)pids=ps();for(const l of execFileSync("netstat",["-ano"],{encoding:"utf8",windowsHide:true}).split("\n")){const c=l.trim().split(/\s+/);const pid=Number(c.at(-1));if(!pids.includes(pid))continue;seen.pids.add(pid);const [proto,local,remote,state]=c;
 if(state==="LISTENING")seen.listen.add(local);else if(proto==="TCP")(/^(127\.|\[::1\]|0\.0\.0\.0|\[::\])/.test(remote)?seen.inside:seen.outside).add(remote.replace(/:\d+$/,/^(127|\[::1)/.test(remote)?"":"$&"))}
 if(pids.length)seen.looks++;await new Promise(r=>setTimeout(r,1000))}
fs.writeFileSync(out,JSON.stringify({looks:seen.looks,javaPrograms:seen.pids.size,listening:[...seen.listen],connectionsToThisMachine:[...seen.inside],connectionsOutside:[...seen.outside]}));
