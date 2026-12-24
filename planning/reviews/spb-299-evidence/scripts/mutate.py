import subprocess,re
A='skills/autonomous/scripts/'
M=[('commit swallows setAside errors',A+'commit.mjs','putBack(e.putBack ?? []); refuse(`${e.message}. Nothing was committed or pushed`);','','can.t be put back'),
('left.length check gone',A+'set-aside.mjs','if (failed || left.length) throw','if (failed) throw','still shows as changed'),
('mx check change check gone',A+'gate-result.mjs','else if (fingerprint(cfg.checkout, own) !== tree || JSON.stringify(contents(cfg.checkout, own)) !== JSON.stringify(held)) result','else if (false) result','mx check runs'),
('BOM strip gone',A+'set-aside.mjs','text.replace(/^(\\uFEFF|\\u00EF\\u00BB\\u00BF)/, "")','text','byte order'),
('own stale check gone',A+'commit.mjs','if (edited.length) refuse','if (false) refuse','makes that result stale'),
('list of an earlier try ignored',A+'set-aside.mjs','if (before?.head !== head)','if (true)','run again, it names'),
('earlier commit list kept',A+'set-aside.mjs','if (before?.head !== head)','if (!before)','only what Studio Pro'),
('reopen advice gone',A+'commit.mjs','${viaStudioPro\n','${false\n','Studio Pro.s window'),
('doc lines not asked of the model',A+'set-aside.mjs','&& found.get(f).docs.every((l) => text?.has(l))','','earlier commit')]
for n,f,a,b,t in M:
    s=open(f,encoding='utf8',newline='').read(); assert s.count(a)==1,(n,s.count(a))
    open(f,'w',encoding='utf8',newline='').write(s.replace(a,b))
    try: r=subprocess.run(['node','--test','--test-name-pattern',t,'test/set-aside.test.mjs'],capture_output=True,text=True,encoding='utf8')
    finally: open(f,'w',encoding='utf8',newline='').write(s)
    print('CAUGHT' if re.search(r'ℹ fail [1-9]',r.stdout) else 'MISSED',n,re.findall(r'ℹ (?:pass|fail) \d+',r.stdout))
