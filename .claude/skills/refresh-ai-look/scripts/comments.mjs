// Finds Hacker News comments about the AI look and shows which signs are named more, or less, than before.
//   node comments.mjs <work folder> [days, default 90]
// Compares the last <days> days with the same length of time before. Writes comments.json, named.txt and new.txt.
import fs from 'fs';import path from 'path';
const [,,out,daysArg]=process.argv;const days=Number(daysArg||90);
if(!out||!(days>0)){console.error('Usage: node comments.mjs <work folder> [days]');process.exit(2)}
fs.mkdirSync(out,{recursive:true});
const now=Math.floor(Date.now()/1000),mid=now-days*86400,start=now-2*days*86400;
// The first half asks about the look in general, so it can turn up signs nobody has listed yet.
const queries=['vibe coded design','vibe coded website','vibe coded UI','vibecoded look','looks vibe coded','AI slop design','AI slop website','slop landing page','slop UI','AI generated website','AI generated design','looks AI generated site','AI design tells','claude design website looks','claude frontend design','claude aesthetic','AI looking website trust','AI design close tab','AI dashboard looks same','every AI app looks the same',
'AI purple gradient','cream background claude','serif claude website','left border AI','cards border AI','pulsing dot AI','status dot vibe coded','all caps vibe coded','monospace claude design','emoji vibe coded UI','fade in scroll AI','AI dark mode website design','inter font AI','rounded cards AI'];
const signs={
  'Purple, indigo, gradients':/purple|indigo|violet|gradient/i,
  'Cream, beige, terracotta':/cream|beige|terracotta|off-white|warm (white|paper|background)/i,
  'Serif or italic headings':/(?<!sans[ -])\bserif|instrument serif|fraunces|playfair|italic/i,
  'Small capitals labels':/all.?caps|uppercase|eyebrow|letter.?spac/i,
  'Monospace':/mono(space)?d?\b|jetbrains/i,
  'Dots, pills, badges':/\bpills?\b|\bbadges?\b|pulsing|blink|(status|green|live) (dot|indicator)|\bdots\b/i,
  'Coloured edge':/(left|top|side|accent|colou?red)[- ](\w+ )?border|border-left|colou?red (line|stripe|edge)/i,
  'Cards and rounded boxes':/\bcards?\b|rounded|\bboxes\b/i,
  'Emoji and icons':/emoji|\bicons?\b/i,
  'Dark, neon, glow':/dark (mode|theme|background)|neon|\bglow/i,
  'Scroll and motion':/fade|scroll|animat/i,
  'Faint or tiny text':/contrast|tiny|small (text|font)|unreadable/i,
  'Notes that explain the obvious':/explain\w* (the obvious|itself|what)|redundant (text|label|copy)|states? the obvious|too much text|useless (text|subtitle)|subtitle|helper text|\bcaptions?\b/i,
  'Inter':/\bInter\b/,
};
const about=/\bAI\b|\bLLMs?\b|claude|gpt|codex|lovable|vibe.?cod|slop/i,look=/website|web ?page|\bsites?\b|landing|\bUI\b|design|\blooks?\b|aesthetic|dashboard/i;
const clean=t=>(t||'').replace(/<[^>]+>/g,' ').replace(/&#x27;|&#39;/g,"'").replace(/&quot;/g,'"').replace(/&#x2F;/g,'/').replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const found=new Map();let failed=0;
const jobs=queries.flatMap(q=>[[q,start,mid],[q,mid,now]]);
await Promise.all(Array.from({length:6},async()=>{while(jobs.length){const [q,a,b]=jobs.shift();
  try{const r=await fetch('https://hn.algolia.com/api/v1/search?'+new URLSearchParams({query:q,tags:'comment',hitsPerPage:'100',numericFilters:`created_at_i>${a},created_at_i<=${b}`}),{signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw new Error(r.status);
    for(const h of (await r.json()).hits)found.set(h.objectID,{id:h.objectID,thread:h.story_id,title:h.story_title||'',date:h.created_at.slice(0,10),recent:h.created_at_i>mid,who:h.author,text:clean(h.comment_text)});
  }catch(e){failed++;console.error(`Search failed: ${q} (${e.message})`)}}}));
// A sign counts only when AI and the look are both mentioned close to it.
const near=(t,re)=>{for(const m of t.matchAll(new RegExp(re.source,re.flags.replace('g','')+'g'))){const w=t.slice(Math.max(0,m.index-220),m.index+m[0].length+220);if(about.test(w)&&look.test(w))return w}};
const comments=[...found.values()].filter(c=>about.test(c.text)&&look.test(c.text)&&!/hired|hiring/i.test(c.title));
const lines=[],fresh=[];
for(const c of comments){c.signs=[];for(const [k,re] of Object.entries(signs)){const w=near(c.text,re);if(w){c.signs.push(k);lines.push([k,c,w])}}if(!c.signs.length&&c.recent)fresh.push(c)}
const threads=(list)=>new Set(list.map(c=>c.thread)).size;
const totals={recent:threads(comments.filter(c=>c.recent)),before:threads(comments.filter(c=>!c.recent))};
const link=c=>`https://news.ycombinator.com/item?id=${c.id}`;
fs.writeFileSync(path.join(out,'comments.json'),JSON.stringify({days,totals,comments}));
fs.writeFileSync(path.join(out,'named.txt'),Object.keys(signs).map(k=>`## ${k}\n`+lines.filter(l=>l[0]===k&&l[1].recent).map(([,c,w])=>`${c.date} ${link(c)} ${w}`).join('\n')).join('\n\n'));
fs.writeFileSync(path.join(out,'new.txt'),fresh.map(c=>`${c.date} ${link(c)} [${c.title}] ${c.text.slice(0,500)}`).join('\n'));
const share=(k,recent)=>{const t=threads(comments.filter(c=>c.recent===recent&&c.signs.includes(k)));return [t,totals[recent?'recent':'before']?Math.round(100*t/totals[recent?'recent':'before']):0]};
console.log(`${comments.length} comments. Discussions: ${totals.recent} in the last ${days} days, ${totals.before} in the ${days} before.${failed?` ${failed} searches failed, so counts are low.`:''}\n`);
console.log('Sign'.padEnd(34)+'last'.padStart(12)+'before'.padStart(12));
for(const k of Object.keys(signs)){const a=share(k,true),b=share(k,false);console.log(k.padEnd(34)+`${a[0]} (${a[1]}%)`.padStart(12)+`${b[0]} (${b[1]}%)`.padStart(12))}
console.log(`\nMatched by word only: read named.txt before trusting a count. ${fresh.length} recent comments name no known sign: read new.txt for new ones.`);
