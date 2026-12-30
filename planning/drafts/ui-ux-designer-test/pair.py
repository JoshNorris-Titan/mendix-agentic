import sys,random,re,shutil,os,json
S=sys.argv[1];n=sys.argv[2];src=json.loads(sys.argv[3])
o=['skill','plain'];random.shuffle(o);d=f'{S}/judge/request-{n}'
os.makedirs(d+'/today',exist_ok=True)
P='C:/Users/josh52/Mendix/spb-throwaway/deployment/web/'
for f in ['pages/Administration.Account_Overview.js','pages/Administration.Account_New.js','pages/Administration.Account_Edit.js','layouts/Atlas_Core.Atlas_Default.js']:
    if os.path.exists(P+f): shutil.copy(P+f,d+'/today/')
for L,a in zip('AB',o):
    os.makedirs(f'{d}/{L}',exist_ok=True); chat,first,final=src[a]
    t=open(f'{S}/{chat}',encoding='utf8').read()
    t=re.sub(r"`?/ux-draft ",'',t); t=re.sub(r"Don't change the app: make me a local web page I can open to see how it would look, and tell me where it is\.",'',t)
    t=re.sub(r'(uxtest(-4)?[\\/])(skill|plain)-\d',r'work',t)
    open(f'{d}/{L}/chat.md','w',encoding='utf8').write(t); shutil.copy(f'{S}/{first}',f'{d}/{L}/first.html'); shutil.copy(f'{S}/{final}',f'{d}/{L}/final.html')
open(f'{S}/key-{n}.json','w').write(json.dumps(dict(zip('AB',o)))); print(n,o)
for r,_,fs in os.walk(d):
    for f in fs:
        if f.endswith(('.md','.html')):
            x=open(r+'/'+f,encoding='utf8').read(); print(r[-10:],f,len(x),re.findall(r'ux-draft|plain-\d|skill-\d',x)[:3])
