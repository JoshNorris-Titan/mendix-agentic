// node shoot.mjs <page.html> <out.png> [width] [javascript to run first]   Full-page picture; prints script errors.
import {spawn} from 'node:child_process';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [,,page,out,wd='1360',js='']=process.argv;const prof=fs.mkdtempSync(path.join(os.tmpdir(),'shoot-'));
const p=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+prof,'about:blank'],{stdio:'ignore'});
const z=ms=>new Promise(r=>setTimeout(r,ms));let port;for(let i=0;i<80&&!port;i++){await z(200);try{port=fs.readFileSync(path.join(prof,'DevToolsActivePort'),'utf8').split('\n')[0]}catch{}}
const t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==='page');const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
let n=0;const w={};ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id)w[m.id]?.(m.result);else if(m.method==='Runtime.exceptionThrown')console.log('error:',m.params.exceptionDetails.exception?.description?.slice(0,200))};
const c=(method,params={})=>new Promise(r=>{w[++n]=r;ws.send(JSON.stringify({id:n,method,params}))});
const size=h=>c('Emulation.setDeviceMetricsOverride',{width:+wd,height:h,deviceScaleFactor:1,mobile:false});
const ev=async e=>(await c('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true})).result;
await c('Runtime.enable');await size(900);await c('Page.navigate',{url:pathToFileURL(path.resolve(page)).href});await z(2500);
if(js){const r=await ev(js);console.log('ran:',r.value??r.description??r.type);await z(700)}
const h=Math.min(8000,(await ev('document.documentElement.scrollHeight')).value);await size(h);await z(500);
fs.writeFileSync(out,Buffer.from((await c('Page.captureScreenshot',{format:'png'})).data,'base64'));console.log(out,wd+'x'+h);await Promise.race([c('Browser.close'),z(3000)]);await z(600);p.kill();try{fs.rmSync(prof,{recursive:true,force:true,maxRetries:3})}catch{}process.exit(0);
