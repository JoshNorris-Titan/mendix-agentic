# makes the run folders: python make.py <run> <side> <job> <n>
import json,os,shutil,subprocess,sys,re
S=os.path.dirname(os.path.abspath(__file__)); H='C:/Users/josh52/Mendix'
run,side,job,n=sys.argv[1:]; n=int(n)
R=json.load(open(S+'/requests.json',encoding='utf8'))[job]
ws=f'{H}/sd-cmp-{run}-proof'; assert not os.path.exists(ws)
g=lambda *a,**k:subprocess.run(['git',*a],check=True,capture_output=True,text=True,**k)
shutil.copytree(f'{H}/sd-cmp-base-proof/main',ws+'/main'); shutil.copytree(f'{H}/sd-cmp-base-proof-remote.git',f'{H}/sd-cmp-{run}-proof-remote.git')
g('remote','set-url','origin',f'{H}/sd-cmp-{run}-proof-remote.git'.replace('/','\\'),cwd=ws+'/main')
port=7860+n; os.makedirs(ws+'/.claude')
w=lambda p,t:(os.makedirs(os.path.dirname(f'{ws}/{p}'),exist_ok=True),open(f'{ws}/{p}','w',encoding='utf8',newline='\n').write(t))
w('.mcp.json',json.dumps({"mcpServers":{"mendix":{"type":"http","url":f"http://localhost:{port}/mcp"}}},indent=1))
w('CLAUDE.md','# Orders\n\nA small app for keeping track of customer orders. The Mendix app is in `main/`.\n')
if side=='today':
  w('.claude/mendix-project.json',json.dumps({"name":"Orders","checkout":"main","mpr":"Throwaway.mpr","mcpPort":port,"studioProVersion":"11.18.0","localAppUrl":f"http://localhost:{8200+n}","allowRunApp":True,"tests":{"unit":False},"autonomous":{"app":f"cmp-{run}","modelPort":port+1000}},indent=1))
  at="2026-12-30T19:00:00Z"; t=R['ticket']
  w(f'work/project-manager/{t}.json',json.dumps({"ticket":t,"title":R['title'],"kind":"Feature","round":1,"summary":R['summary'],"criteria":R['criteria'],"screenChanges":True,"designLevel":1,"settled":[],"questions":[],"approval":{"answer":"approved","round":1,"at":at}},indent=1))
  w(f'work/ui-ux-designer/{t}.json',json.dumps({"ticket":t,"title":R['title'],"round":1,"projectManagerRound":1,"designNote":R['design'],"designs":[{"id":"A","title":"In the app's own look","summary":R['design'],"frame":{"width":700},"markup":f"<div data-ux-changed><p>{R['design']}</p></div>"}],"questions":[],"approval":{"answer":"approved","round":1,"projectManagerRound":1,"at":at}},indent=1))
  w(f'work/tickets/{t}.md',f"# {t} {R['title']}\n\n"+'\n\n'.join(R['summary'])+'\n\n'+'\n'.join('- '+c for c in R['criteria'])+f"\n\nDesign: {R['design']}\n")
  w('.gitignore','/main/\n.claude/state/\n'); g('init','-b','main',cwd=ws); g('add','-A',cwd=ws); g('commit','-m','Workspace',cwd=ws)
else:
  shutil.copytree(S+'/draft',ws+'/.claude/skills/sd-draft'); f=ws+'/.claude/skills/sd-draft/SKILL.md'
  t=open(f,encoding='utf8').read(); open(f,'w',encoding='utf8',newline='\n').write(re.sub(r'^name: solution-developer','name: sd-draft',t,flags=re.M))
for p in (ws,f'{H}/sd-cmp-{run}-proof-remote.git'): subprocess.run(['icacls',p.replace('/','\\'),'/setowner','josh52','/T','/C','/Q'],check=True,capture_output=True)
c=json.load(open(S+'/apps.json')) if os.path.exists(S+'/apps.json') else {**json.load(open(S+'/../cmp-apps.json')),'apps':{}}
c['apps'][f'cmp-{run}']={"mpr":f"{ws}/main/Throwaway.mpr","port":port,"args":["--enable-automation-mode"],"version":"11.18.0","studioPro":"C:/Program Files/Mendix/11.18.0/modeler/studiopro.exe","modelPort":port+1000,"hosts":["studio-box-2"]}
json.dump(c,open(S+'/apps.json','w'),indent=1); print(ws,port)
