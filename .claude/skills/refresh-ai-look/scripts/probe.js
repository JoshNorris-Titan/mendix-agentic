(()=>{
const vis=e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1};
const cs=e=>getComputedStyle(e);
const T=e=>(e.innerText||e.textContent||'').replace(/\s+/g,' ').trim();
const cv=document.createElement('canvas');cv.width=cv.height=1;const cx=cv.getContext('2d',{willReadFrequently:true});
const cache={};
const rgb=c=>{if(cache[c])return cache[c];cx.clearRect(0,0,1,1);cx.fillStyle='#000';cx.fillStyle=c;cx.fillRect(0,0,1,1);const d=cx.getImageData(0,0,1,1).data;return cache[c]=[d[0],d[1],d[2],d[3]/255]};
const hsl=([r,g,b])=>{r/=255;g/=255;b/=255;const M=Math.max(r,g,b),m=Math.min(r,g,b),l=(M+m)/2,d=M-m;if(!d)return[0,0,l*100];const s=d/(1-Math.abs(2*l-1));let h=M==r?((g-b)/d)%6:M==g?(b-r)/d+2:(r-g)/d+4;return[(h*60+360)%360,s*100,l*100]};
const purple=c=>{const k=rgb(c);if(k[3]<.3)return false;const[h,s,l]=hsl(k);return h>=235&&h<=300&&s>35&&l>20&&l<88};
const colsIn=s=>s.match(/(?:rgba?|oklch|oklab|hsla?|color|lab|lch)\([^()]*\)/g)||[];
const all=[...document.querySelectorAll('body *')].filter(e=>!e.closest('svg')||e.tagName=='svg').slice(0,9000);
const text=T(document.body||document.documentElement),words=text.split(/\s+/).filter(Boolean).length;
const R={title:document.title,words,els:all.length,H:document.documentElement.scrollHeight};
const fam=e=>cs(e).fontFamily.split(',')[0].replace(/["']/g,'').trim();
// text weighted fonts, uppercase labels
const F={};let leaf=[];
for(const e of all){if(/^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName))continue;let own='';for(const n of e.childNodes)if(n.nodeType==3)own+=n.data;own=own.replace(/\s+/g,' ').trim();if(own&&vis(e)){const f=fam(e);F[f]=(F[f]||0)+own.length;leaf.push([e,own])}}
R.fonts=Object.entries(F).sort((a,b)=>b[1]-a[1]).slice(0,5);
const h1=[...document.querySelectorAll('h1')].find(e=>vis(e)&&T(e));
const heads=[...document.querySelectorAll('h1,h2,h3')].filter(e=>vis(e)&&T(e));
const H=h1||heads[0];
if(H){const c=cs(H);R.h1={t:T(H).slice(0,140),font:fam(H),stack:c.fontFamily.slice(0,120),size:parseFloat(c.fontSize),w:c.fontWeight,align:c.textAlign,ls:c.letterSpacing};
 const kids=[...H.querySelectorAll('*')].filter(k=>T(k)&&T(k).length<T(H).length);
 R.h1.accentItalic=kids.some(k=>cs(k).fontStyle=='italic'&&c.fontStyle!='italic');
 R.h1.accentColour=kids.some(k=>cs(k).color!=c.color&&rgb(cs(k).color)[3]>.5||/text/.test(cs(k).webkitBackgroundClip||cs(k).backgroundClip));}
R.headDash=heads.filter(h=>/—/.test(T(h))).length;R.heads=heads.length;
R.emDash=(text.match(/—/g)||[]).length;R.enDashSp=(text.match(/ – /g)||[]).length;R.midDot=(text.match(/ [·•] /g)||[]).length;
R.arrow=(text.match(/[→↗]/g)||[]).length;
const em=text.match(/\p{Extended_Pictographic}/gu)||[];R.emoji=em.filter(x=>!/[©®™↔-↪▶◀☰✓✔✕✖]/u.test(x)).length;
R.emojiHead=heads.filter(h=>/\p{Emoji_Presentation}/u.test(T(h))).length;
R.sparkle=(text.match(/[✨✦✧⚡]/gu)||[]).length+document.querySelectorAll('.lucide-sparkles,.lucide-zap,.lucide-sparkle').length;
const gt=all.filter(e=>vis(e)&&(cs(e).webkitBackgroundClip||cs(e).backgroundClip||'').includes('text')&&/gradient/.test(cs(e).backgroundImage)&&T(e));
R.gradText=gt.length;R.gradTextHead=gt.filter(e=>e.closest('h1,h2')||e.querySelector('h1,h2')).length;
const gr=all.filter(e=>vis(e)&&/gradient/.test(cs(e).backgroundImage)&&!gt.includes(e));
R.grad=gr.length;R.gradPurple=[...gr,...gt].filter(e=>colsIn(cs(e).backgroundImage).some(purple)).length;
// eyebrow labels
const up=leaf.filter(([e,t])=>{const c=cs(e);const caps=c.textTransform=='uppercase'||(t.length>4&&t==t.toUpperCase()&&/[A-Z]{4}/.test(t));return caps&&parseFloat(c.fontSize)<=14&&t.length<50&&t.length>2&&!e.closest('button')});
R.capsSmall=up.length;R.capsSpaced=up.filter(([e])=>parseFloat(cs(e).letterSpacing)>=.5).length;
const hr=heads.map(h=>h.getBoundingClientRect());
const eb=up.filter(([e])=>{const r=e.getBoundingClientRect();return hr.some(q=>q.top>=r.bottom-4&&q.top-r.bottom<48&&Math.abs((q.left+q.width/2)-(r.left+r.width/2))<Math.max(q.width,r.width)/2+20)});
R.eyebrow=eb.length;R.eyebrowMono=eb.filter(([e])=>/mono|code/i.test(cs(e).fontFamily.split(',')[0])).length;R.eyebrowEx=eb.slice(0,4).map(x=>x[1]);
R.monoLabel=leaf.filter(([e,t])=>/mono|code/i.test(fam(e))&&t.length<40&&!e.closest('pre,code')).length;
// pill above h1
R.pill=false;if(H){const q=H.getBoundingClientRect();const p=all.find(e=>{if(H.contains(e)||e.contains(H))return false;const r=e.getBoundingClientRect(),t=T(e);if(!t||t.length>70||r.height<18||r.height>52||r.width>520)return false;if(!(r.bottom<=q.top+4&&q.top-r.bottom<110))return false;if(r.right<q.left-10||r.left>q.right+10)return false;const c=cs(e);return parseFloat(c.borderTopLeftRadius)>=r.height/2-2&&(parseFloat(c.borderTopWidth)>0||rgb(c.backgroundColor)[3]>.03)});if(p&&!p.closest('nav,header ul')){R.pill=true;R.pillT=T(p)}}
// cards
const isCard=e=>{const r=e.getBoundingClientRect();if(r.width<150||r.width>760||r.height<80||r.height>900)return false;const c=cs(e);if(!T(e))return false;const b=parseFloat(c.borderTopWidth)>0&&rgb(c.borderTopColor)[3]>.03,s=c.boxShadow!='none'&&!/^(rgba\(0, 0, 0, 0\)[^,]*,? ?)+$/.test(c.boxShadow),bg=rgb(c.backgroundColor)[3]>.03&&e.parentElement&&c.backgroundColor!=cs(e.parentElement).backgroundColor;return b||s||bg};
const cards=all.filter(e=>!/^(BUTTON|INPUT|TEXTAREA|IMG|NAV|HEADER|FOOTER)$/.test(e.tagName)&&isCard(e));
R.cards=cards.length;const rad=cards.map(e=>parseFloat(cs(e).borderTopLeftRadius)||0).sort((a,b)=>a-b);R.cardRad=rad.length?rad[rad.length>>1]:null;
R.cardsBordShadow=cards.filter(e=>parseFloat(cs(e).borderTopWidth)>0&&cs(e).boxShadow!='none').length;
const kidRows=p=>{const k=[...p.children].filter(vis);const m={};for(const e of k){const r=e.getBoundingClientRect();(m[Math.round(r.top/3)]??=[]).push([e,r])}return Object.values(m)};
const eq=row=>{const w=row.map(x=>x[1].width),h=row.map(x=>x[1].height);return Math.max(...w)-Math.min(...w)<4&&w[0]>150&&Math.max(...h)-Math.min(...h)<6&&h[0]>80};
const cs_=new Set(cards);const hasCard=e=>cs_.has(e)||[...e.children].some(c=>cs_.has(c)&&c.getBoundingClientRect().height>e.getBoundingClientRect().height*.85);
let r3=0,r3i=0,r3e=0,r4=0,stat=0;
for(const p of all){if(p.children.length<3)continue;for(const row of kidRows(p)){if(row.length==3&&eq(row)){const el=row.map(x=>x[0]);const ic=el.every(e=>{const s=e.querySelector('svg,i,[class*=icon]');return s&&s.getBoundingClientRect().width<=64&&s.getBoundingClientRect().width>0||/^\s*\p{Emoji_Presentation}/u.test(T(e))});const hd=el.every(e=>e.querySelector('h2,h3,h4,h5')||T(e).length>30);if(hd&&el.every(hasCard)){r3++;if(ic)r3i++}else if(hd&&ic)r3e++}
 if(row.length==4&&eq(row)&&row.every(x=>hasCard(x[0])))r4++;
 if(row.length>=3&&row.length<=5){const ok=row.every(([e,r])=>{const t=T(e);return t.length<70&&r.height<220&&[...e.querySelectorAll('*'),e].some(k=>/^[<>~$€£+]?\d[\d.,]*\s?(%|\+|k|K|M|B|x|s|ms|hrs?|\/7|★)?\+?$/.test(T(k))&&parseFloat(cs(k).fontSize)>=22)});if(ok)stat++}}}
R.row3=r3;R.row3icon=r3i;R.row3plainIcon=r3e;R.row4=r4;R.statRow=stat;
// one sided border
const sides=e=>{const c=cs(e);return['Top','Right','Bottom','Left'].map(s=>[parseFloat(c['border'+s+'Width'])||0,c['border'+s+'Color']])};
R.sideL=0;R.sideT=0;for(const e of all){if(!vis(e)||!T(e))continue;const r=e.getBoundingClientRect();if(r.width<120||r.height<36||/^(TABLE|TR|TD|INPUT)$/.test(e.tagName))continue;const s=sides(e);const sat=c=>{const k=rgb(c);return k[3]>.25&&hsl(k)[1]>25&&(Math.max(k[0],k[1],k[2])-Math.min(k[0],k[1],k[2]))>40};if(s[3][0]>=2&&s[3][0]<=8&&s[3][0]>s[1][0]&&s[3][0]>s[0][0]&&sat(s[3][1]))R.sideL++;if(s[0][0]>=2&&s[0][0]>s[2][0]&&s[0][0]>s[3][0]&&sat(s[0][1])&&cs_.has(e))R.sideT++}
// icons
const svgs=[...document.querySelectorAll('svg')].filter(vis);R.svgs=svgs.length;
R.lucide=svgs.filter(s=>/lucide/.test(s.getAttribute('class')||'')).length;
R.stroke24=svgs.filter(s=>s.getAttribute('viewBox')=='0 0 24 24'&&s.getAttribute('stroke')=='currentColor'&&s.getAttribute('fill')=='none').length;
R.fa=document.querySelectorAll('i[class*="fa-"],svg[data-icon]').length;R.material=document.querySelectorAll('[class*=material-icons],[class*=material-symbols]').length;
R.iconTile=all.filter(e=>{const r=e.getBoundingClientRect();if(r.width<28||r.width>84||Math.abs(r.width-r.height)>3||/^(BUTTON|A)$/.test(e.tagName)||e.closest('button,nav'))return false;const c=cs(e);if(!(rgb(c.backgroundColor)[3]>.03||/gradient/.test(c.backgroundImage)||parseFloat(c.borderTopWidth)>0)||parseFloat(c.borderTopLeftRadius)<6)return false;return (e.children.length==1&&e.children[0].tagName=='svg'&&!T(e))||/^\p{Emoji_Presentation}$/u.test(T(e))}).length;
// scroll in
const VH=innerHeight;const hid=all.filter(e=>{const r=e.getBoundingClientRect();return parseFloat(cs(e).opacity)<.05&&r.top>VH*.9&&r.width>200&&r.height>30&&T(e).length>15});
R.scrollIn=hid.filter(e=>cs(e).transform!='none'||/opacity/.test(e.getAttribute('style')||'')||e.hasAttribute('data-aos')||/fade|reveal|animate/i.test(e.className+'')).length;
R.pulse=all.filter(e=>vis(e)&&/pulse|ping|blink/i.test(cs(e).animationName)&&e.getBoundingClientRect().width<24).length;
R.blob=all.filter(e=>{const m=/blur\((\d+)/.exec(cs(e).filter);return m&&+m[1]>=30&&e.getBoundingClientRect().width>100}).length;
R.radialGlow=gr.filter(e=>/radial/.test(cs(e).backgroundImage)&&e.getBoundingClientRect().width>300).length;
R.gridBg=gr.filter(e=>{const m=/^(\d+)px/.exec(cs(e).backgroundSize);return m&&+m[1]>=8&&+m[1]<=100&&e.getBoundingClientRect().width>400}).length;
R.glass=all.filter(e=>vis(e)&&/blur/.test(cs(e).backdropFilter||'')).length;
R.navGlass=all.some(e=>vis(e)&&/blur/.test(cs(e).backdropFilter||'')&&e.getBoundingClientRect().top<30&&e.getBoundingClientRect().width>600&&e.getBoundingClientRect().height<120);
R.glow=all.filter(e=>{const s=cs(e).boxShadow;if(!vis(e)||s=='none')return false;return colsIn(s).some(c=>{const k=rgb(c);return k[3]>.1&&hsl(k)[1]>45&&Math.max(...k.slice(0,3))-Math.min(...k.slice(0,3))>60})&&/ [1-9]\d(\.\d+)?px/.test(s)}).length;
// buttons
const bt=all.filter(e=>vis(e)&&(e.tagName=='BUTTON'||e.tagName=='A'||e.getAttribute('role')=='button')&&T(e)&&T(e).length<45&&e.getBoundingClientRect().height>=28&&e.getBoundingClientRect().height<=84&&e.getBoundingClientRect().width>60);
const sol=bt.filter(e=>{const c=cs(e);return rgb(c.backgroundColor)[3]>.6||/gradient/.test(c.backgroundImage)});
const acc={};for(const e of sol){const c=cs(e);const k=/gradient/.test(c.backgroundImage)&&colsIn(c.backgroundImage)[0]||c.backgroundColor;const q=rgb(k),[h,s,l]=hsl(q);let n;if(Math.max(...q.slice(0,3))-Math.min(...q.slice(0,3))<30)n=l<35?'black':'grey/white';else n=h<20||h>=340?'red':h<48?'orange/amber':h<70?'yellow':h<165?'green':h<200?'teal/cyan':h<235?'blue':h<300?'purple/indigo':'pink';acc[n]=(acc[n]||0)+1}
R.accent=acc;R.btnRadius=sol.length?(()=>{const a=sol.map(e=>Math.min(parseFloat(cs(e).borderTopLeftRadius)||0,e.getBoundingClientRect().height/2)/(e.getBoundingClientRect().height/2)).sort((x,y)=>x-y);return a[a.length>>1]})():null;
R.btnArrow=bt.filter(e=>/[→↗]\s*$/.test(T(e))||e.querySelector('.lucide-arrow-right,.lucide-arrow-up-right')).length;
R.pair=false;if(H){const q=H.getBoundingClientRect();const n=bt.filter(e=>{const r=e.getBoundingClientRect();return r.top>q.bottom-5&&r.top<q.bottom+330});R.pair=n.some(a=>sol.includes(a)&&n.some(b=>b!=a&&Math.abs(a.getBoundingClientRect().top-b.getBoundingClientRect().top)<8&&cs(a).backgroundColor!=cs(b).backgroundColor))}
// page bg
let bgE=document.elementFromPoint(8,Math.min(VH-10,500))||document.body,bg=[255,255,255,0];while(bgE){const k=rgb(cs(bgE).backgroundColor);if(k[3]>.6){bg=k;break}bgE=bgE.parentElement}if(!bg[3])bg=[255,255,255,1];
const bh=hsl(bg);R.bg=bg.slice(0,3).join(',');R.bgKind=bh[2]<20?'dark':bh[2]>88&&bg[0]-bg[2]>=5&&bh[0]>=20&&bh[0]<=75?'cream':bh[2]>96?'white':bh[2]>88?'off-white':'colour/mid';
R.numLabel=leaf.filter(([e,t])=>/^0\d[.)\/]?$|^0\d\s*[—\/·-]/.test(t)).length;
R.shadcn=document.querySelectorAll('[class*="text-muted-foreground"]').length;R.tailwind=document.querySelectorAll('[class*="flex items-center"]').length;
R.radix=document.querySelectorAll('[data-radix-collection-item],[data-slot],[data-state]').length;
const low=text.toLowerCase();const W=['seamless','effortless','elevate','unlock','supercharge','streamline','transform your','empower','without the','no credit card','trusted by','built for','in minutes','not just','craft'];R.copy=W.filter(w=>low.includes(w));
R.builder=/lovable|gptengineer|gpt-engineer|base44|bolt\.new|v0\.dev|v0\.app/i.test(document.documentElement.outerHTML);
R.sample=text.slice(0,250);
return JSON.stringify(R)})()
