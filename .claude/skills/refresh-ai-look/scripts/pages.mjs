// Counts design signs in AI-built pages against pages made by people.
//   node pages.mjs <ai-pages.json> <work folder> [earlier counts.json]
// ai-pages.json: [{"id":"ai001","source":"lovable-community","url":"https://..."}]. The people-made pages come from people-pages.json.
// Pages already captured in the work folder are not opened again. Ids listed in <work folder>/exclude.txt are left out of the count.
import fs from 'fs';import os from 'os';import path from 'path';import {spawn} from 'child_process';import {fileURLToPath} from 'url';
const here=path.dirname(fileURLToPath(import.meta.url));
const [,,listFile,outArg,earlier]=process.argv;
if(!listFile||!outArg){console.error('Usage: node pages.mjs <ai-pages.json> <work folder> [earlier counts.json]');process.exit(2)}
const out=path.resolve(outArg);const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const list=[...read(listFile).map(x=>({...x,group:'ai'})),...read(path.join(here,'people-pages.json'))];
if(new Set(list.map(x=>x.id)).size!==list.length){console.error('Two pages share an id.');process.exit(2)}
for(const d of ['results','pictures'])fs.mkdirSync(path.join(out,d),{recursive:true});
const resultFile=x=>path.join(out,'results',x.id+'.json');
// A saved result counts only if it is for the same address and worked.
const done=x=>{try{const r=read(resultFile(x));return r.url===x.url&&r.d&&!r.error}catch{return false}};
const todo=list.filter(x=>!done(x));
if(todo.length)await capture(todo);

async function capture(todo){
  const chrome=[process.env.CHROME,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p&&fs.existsSync(p));
  if(!chrome){console.error('No Chrome or Edge found. Set CHROME to its path.');process.exit(1)}
  const probe=fs.readFileSync(path.join(here,'probe.js'),'utf8');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ai-look-'));
  const ch=spawn(chrome,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--mute-audio','--deny-permission-prompts','--window-size=1440,900','about:blank'],{stdio:'ignore'});
  const sleep=t=>new Promise(r=>setTimeout(r,t));
  let address;for(let i=0;i<60&&!address;i++){await sleep(250);try{const [port,p]=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split('\n');address=`ws://127.0.0.1:${port}${p}`}catch{}}
  if(!address){ch.kill();console.error('The browser did not start.');process.exit(1)}
  const ws=new WebSocket(address);await new Promise((a,b)=>{ws.onopen=a;ws.onerror=b});
  let n=0;const waiting={};
  ws.onmessage=m=>{const d=JSON.parse(m.data),w=waiting[d.id];if(!w)return;delete waiting[d.id];clearTimeout(w.timer);d.error?w.no(new Error(d.error.message)):w.yes(d.result)};
  const send=(method,params={},sessionId)=>new Promise((yes,no)=>{const id=++n;waiting[id]={yes,no,timer:setTimeout(()=>{delete waiting[id];no(new Error('timeout '+method))},45000)};ws.send(JSON.stringify({id,method,params,sessionId}))});
  const agent=(await send('Browser.getVersion')).userAgent.replace('Headless','');
  await send('Browser.setDownloadBehavior',{behavior:'deny'});
  async function one(x){
    const r={...x};let target,context;
    try{
      context=(await send('Target.createBrowserContext')).browserContextId;
      target=(await send('Target.createTarget',{url:'about:blank',browserContextId:context})).targetId;
      const s=(await send('Target.attachToTarget',{targetId:target,flatten:true})).sessionId;
      const run=async e=>{const a=await send('Runtime.evaluate',{expression:e,returnByValue:true,timeout:40000},s);if(a.exceptionDetails)throw new Error(a.exceptionDetails.exception?.description?.slice(0,200)||'script error');return a.result.value};
      const picture=async name=>fs.writeFileSync(path.join(out,'pictures',name),Buffer.from((await send('Page.captureScreenshot',{format:'jpeg',quality:55},s)).data,'base64'));
      await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false},s);
      await send('Network.setUserAgentOverride',{userAgent:agent},s);await send('Page.enable',{},s);
      const nav=await send('Page.navigate',{url:x.url},s);if(nav.errorText)throw new Error(nav.errorText);
      await sleep(6000);
      r.d=JSON.parse(await run(probe));
      await picture(x.id+'-a.jpg');await run('window.scrollTo({top:1100,behavior:"instant"})');await sleep(1000);await picture(x.id+'-b.jpg');
    }catch(e){r.error=String(e.message).split('\n')[0]}
    if(target)await send('Target.closeTarget',{targetId:target}).catch(()=>{});
    if(context)await send('Target.disposeBrowserContext',{browserContextId:context}).catch(()=>{});
    fs.writeFileSync(resultFile(x),JSON.stringify(r));console.log(x.id,r.error||'ok',x.url);
  }
  const queue=[...todo];await Promise.all(Array.from({length:12},async()=>{while(queue.length)await one(queue.shift())}));
  await send('Browser.close').catch(()=>{});await sleep(1500);ch.kill();
  try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300})}catch{}
}

const excludeFile=path.join(out,'exclude.txt');
const exclude=new Set(fs.existsSync(excludeFile)?fs.readFileSync(excludeFile,'utf8').split(/\s+/).filter(Boolean):[]);
const all=list.filter(x=>fs.existsSync(resultFile(x))).map(x=>({...read(resultFile(x)),group:x.group,source:x.source}));
// Under 60 words is nearly always a sign-in wall, an error or a page that never loaded.
const used=all.filter(x=>x.d&&!x.error&&x.d.words>=60&&!exclude.has(x.id));
// sites and apps are both made by people; apps are working business apps and tools, not marketing pages.
const groups=Object.fromEntries(['ai','sites','apps'].map(g=>[g,used.filter(x=>x.group===g)]));

const heading=d=>d.h1?.font||'',body=d=>d.fonts[0]?.[0]||'',anyFont=(d,re)=>re.test(heading(d))||d.fonts.some(f=>re.test(f[0]));
const button=d=>Object.entries(d.accent).filter(a=>!/black|grey/.test(a[0])).sort((a,b)=>b[1]-a[1])[0]?.[0];
const serif=d=>/playfair|instrument serif|fraunces|cormorant|dm serif|lora|merriweather|newsreader|crimson|baskerville|garamond|source serif|georgia|young serif|bodoni|marcellus|caslon/i.test(heading(d))||/(^|, ?)(ui-)?serif\b/.test(d.h1?.stack||'');
const signs={
  'Small capitals label above a heading':d=>d.eyebrow>=1,
  'Three or more of those labels':d=>d.eyebrow>=3,
  'Five or more spaced small capitals labels':d=>d.capsSpaced>=5,
  'Five or more short monospace labels':d=>d.monoLabel>=5,
  'Numbered labels (01, 02)':d=>d.numLabel>=2,
  'Pill above the main heading':d=>d.pill,
  'One word of the main heading in another colour':d=>!!d.h1?.accentColour,
  'One word of the main heading in italics':d=>!!d.h1?.accentItalic,
  'Main heading centred':d=>d.h1?.align==='center',
  'Arrow on a button':d=>d.btnArrow>0,
  'Two buttons side by side under it':d=>d.pair,
  'Serif main heading':serif,
  'Cream page':d=>d.bgKind==='cream',
  'Cream page and serif heading':d=>d.bgKind==='cream'&&serif(d),
  'Orange or amber main button':d=>button(d)==='orange/amber',
  'Purple or indigo main button':d=>button(d)==='purple/indigo',
  'Purple gradient':d=>d.gradPurple>0,
  'Gradient text':d=>d.gradText>0,
  'Five or more gradients':d=>d.grad>=5,
  'Dark page':d=>d.bgKind==='dark',
  'Coloured glow':d=>d.glow>0,
  'Blurred blob':d=>d.blob>0,
  'Frosted glass':d=>d.glass>0,
  'Grid or dot background':d=>d.gridBg>0,
  'Three equal cards in a row':d=>d.row3>0,
  'Three equal blocks, each with an icon':d=>d.row3icon+d.row3plainIcon>0,
  'Four equal cards in a row':d=>d.row4>0,
  'Ten or more cards':d=>d.cards>=10,
  'Three or more cards with both border and shadow':d=>d.cardsBordShadow>=3,
  'Coloured stripe on the left edge':d=>d.sideL>0,
  'Coloured stripe on the top edge':d=>d.sideT>0,
  'Row of big numbers':d=>d.statRow>0,
  'Icon in a tinted square':d=>d.iconTile>=1,
  'Three or more of those icons':d=>d.iconTile>=3,
  'Lucide icons':d=>d.lucide>0,
  'Emoji':d=>d.emoji>0,
  'Sparkle or lightning icon':d=>d.sparkle>0,
  'Pulsing dot':d=>d.pulse>0,
  'Content hidden until scrolled to':d=>d.scrollIn>0,
  'Three or more em dashes':d=>d.emDash>=3,
  'Em dash in a heading':d=>d.headDash>0,
  'Inter':d=>anyFont(d,/^inter\b/i),
  'Geist':d=>anyFont(d,/^geist/i),
  'Space Grotesk':d=>anyFont(d,/space grotesk/i),
};
// How many of these pile up on one page. Keep the set the same between runs, or the comparison breaks.
const pile=['Arrow on a button','Three or more of those icons','Three equal cards in a row','Sparkle or lightning icon','Gradient text','Blurred blob','Coloured glow','Frosted glass','Numbered labels (01, 02)','Pill above the main heading','Row of big numbers','Lucide icons'];
const piled=n=>d=>pile.filter(k=>signs[k](d)).length>=n;
signs['PILE-UP: three or more of the twelve']=piled(3);
signs['PILE-UP: six or more of the twelve']=piled(6);
const top=(v,f)=>Object.entries(v.reduce((c,x)=>{const k=f(x.d)||'(none)';c[k]=(c[k]||0)+1;return c},{})).sort((a,b)=>b[1]-a[1]).slice(0,8);
const counts={date:new Date().toISOString().slice(0,10),pages:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length])),signs:{},headingFonts:{},bodyFonts:{}};
for(const [k,f] of Object.entries(signs))counts.signs[k]=Object.fromEntries(Object.entries(groups).map(([g,v])=>[g,v.length?Math.round(100*v.filter(x=>f(x.d)).length/v.length):null]));
for(const [g,v] of Object.entries(groups)){counts.headingFonts[g]=top(v,heading);counts.bodyFonts[g]=top(v,body)}
fs.writeFileSync(path.join(out,'counts.json'),JSON.stringify(counts,null,1));
const before=earlier&&read(earlier);const pc=v=>(v==null?'-':v+'%').padStart(8);
console.log(`\nPages counted: AI ${groups.ai.length}, people's sites ${groups.sites.length}, people's apps ${groups.apps.length}. Left out: ${all.length-used.length}.`);
console.log(''.padEnd(50)+'AI'.padStart(8)+'sites'.padStart(8)+'apps'.padStart(8)+(before?'AI then'.padStart(9):''));
for(const [k,v] of Object.entries(counts.signs).sort((a,b)=>(b[1].ai-b[1].sites)-(a[1].ai-a[1].sites)))console.log(k.padEnd(50)+pc(v.ai)+pc(v.sites)+pc(v.apps)+(before?' '+pc(before.signs[k]?.ai):''));
for(const g of Object.keys(groups))console.log(`Heading fonts, ${g}: `+counts.headingFonts[g].map(f=>f.join(' ')).join(', '));
console.log('Left out: '+all.filter(x=>!used.includes(x)).map(x=>`${x.id} (${x.error||(exclude.has(x.id)?'excluded':x.d?.words+' words')})`).join(', '));
