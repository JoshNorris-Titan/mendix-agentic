import sys,zipfile,os
for v in ('11.12.6','11.17.0'):
    root=f'C:/Program Files/Mendix/{v}'; n=nested=bad=0; exact=[]; like=set()
    for d,_,fs in os.walk(root):
        for f in fs:
            if not f.lower().endswith('.jar'): continue
            n+=1; p=os.path.join(d,f)
            try: names=zipfile.ZipFile(p).namelist()
            except Exception as e: bad+=1; print('unreadable',p,e); continue
            nested+=any(x.lower().endswith('.jar') for x in names)
            for x in names:
                b=x.rsplit('/',1)[-1]
                if b=='CustomJavaAction.class': exact.append((p,x))
                elif 'CustomJavaAction' in x: like.add((os.path.relpath(p,root),x))
    print(f'{v}: {n} jars under {root}, {bad} unreadable, {nested} with a jar inside; CustomJavaAction.class in {len(exact)}: {exact}')
    for l in sorted(like): print('   like it:',*l)
