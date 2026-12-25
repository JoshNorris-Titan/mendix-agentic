import subprocess,sys
R=sys.argv[1]+'/plugins/mendix-agentic/'; S=R+'skills/autonomous/scripts/'
ms=[('box-not-pressed','sp-commit.ps1',"Press $b 'the box''s button'","$null = $b"),
('any-box','sp-commit.ps1',"if ($m -notlike '*changes*could not be sent to the remote repository*') { return $null }",""),
('still-open-unsaid','sp-commit.ps1',"$left = if (& $openNow)","$left = if ($false)"),
('unsent-commits','sp-commit.ps1',"  exit 0\n}\nInvoke-Menu","}\nInvoke-Menu"),
('timeout-is-failure','commit.mjs','return said ? {','return true ? {'),
('box-not-looked-for','commit.mjs','if (p.ok || p.signIn || !p.timedOut) return p;','return p;')]
for n,f,a,b in ms:
  s=open(S+f,encoding='utf8',newline='').read(); u=s.replace('\r\n','\n'); assert u.count(a)==1,(n,u.count(a))
  open(S+f,'w',encoding='utf8',newline='').write(u.replace(a,b))
  r=subprocess.run(['node','--test','--test-name-pattern',"Studio Pro's box after|a push over the connection that gets",R+'test/set-aside.test.mjs'],capture_output=True,text=True,encoding='utf8')
  print(n,'KILLED' if r.returncode else 'SURVIVED'); open(S+f,'w',encoding='utf8',newline='').write(s)
