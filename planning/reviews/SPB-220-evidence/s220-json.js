const fs=require('fs');
const stamp='before-spb-220';
function edit(p,fn){fs.copyFileSync(p,p+'.'+stamp+'.bak');const j=JSON.parse(fs.readFileSync(p,'utf8'));fn(j);fs.writeFileSync(p,JSON.stringify(j,null,2));console.log('edited',p);}
edit('C:/Users/Josh/.claude/plugins/installed_plugins.json',j=>{
  for(const k of ['mendix-agentic@mendix-agentic','mendix-starter@mendix-agentic']){
    const before=j.plugins[k].length;
    j.plugins[k]=j.plugins[k].filter(r=>!/\\Mendix\\(Talon Scheduler|Hubspot POC)$/i.test(r.projectPath||''));
    console.log(k,'records',before,'->',j.plugins[k].length);
    if(!j.plugins[k].length) delete j.plugins[k];
  }});
edit('C:/Users/Josh/.claude-accounts/personal/plugins/known_marketplaces.json',j=>{console.log('had mendix-agentic:',!!j['mendix-agentic']);delete j['mendix-agentic'];});
