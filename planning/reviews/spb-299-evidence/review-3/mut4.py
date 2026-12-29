import subprocess,sys
R=sys.argv[1]+'/plugins/mendix-agentic/'; A=R+'skills/autonomous/scripts/'
ms=[('erased-ignored',A+'set-aside.mjs','if (gone.length) {\n    let','if (false) {\n    let',"wrote back to just|erased"),
('whole-change-unsaid',A+'set-aside.mjs','else if (start.get(f) === blobs.get(f)) lost','else if (false) lost',"wrote back to just"),
('committed-as-lost',A+'set-aside.mjs','else if (start.get(f) === blobs.get(f)) lost','else lost',"wrote back to just"),
('no-kept-path',A+'set-aside.mjs','${kept[f] ? `','${false ? `',"wrote back to just"),
('gone-put-back',A+'set-aside.mjs',' && now.get(f) !== "gone"), removed','), removed',"makes or removes|renamed action"),
('new-unnamed',A+'set-aside.mjs',', ...newFiles(checkout)]',']',"no recorded start wrote"),
('ignored-named',A+'start-record.mjs','"--exclude-standard", ','',"no recorded start wrote"),
('case-twice',A+'start-record.mjs','files[g && !blobs.has(f) && fs.existsSync(path.join(checkout, g)) ? g : f]','files[f]',"only in case"),
('killed-forgotten',A+'start-record.mjs','cut: rec ? cutShort(checkout, rec) : {},','',"was killed, or whose"),
('damaged-unsaid',A+'set-aside.mjs','unsure: damaged &&','unsure: false &&',"was killed, or whose"),
('old-copies-stay',A+'start.mjs',', "-starts", "-set-aside"]',']',"starting a ticket over"),
('park-forgets',A+'park.mjs','const kept = refs.map','const kept = (commits ? refs : []).map',"a park keeps"),
('park-others',A+'park.mjs',' && /^[0-9a-f]{10}$/.test(r.slice(PARKED.length + ticket.length + 1))','',"a park keeps"),
('stale-unexplained',A+'commit.mjs','run it again${erased}','run it again',"edit a start erased"),
('waiting-unsaid',A+'commit.mjs','${why}${waiting()}','${why}',"note is damaged or gone"),
('hook-run-only',R+'hooks/guard-handlers.mjs','!["status", "stop"].includes(asked())','asked() === "run"',"notes its start right before"),
('hook-text-payload',R+'hooks/guard-handlers.mjs','if (typeof p === "string") try','if (false) try',"notes its start right before")]
for n,f,a,b,t in ms:
  s=open(f,encoding='utf8',newline='').read(); u=s.replace('\r\n','\n'); assert u.count(a)==1,(n,u.count(a))
  open(f,'w',encoding='utf8',newline='').write(u.replace(a,b))
  r=subprocess.run(['node','--test','--test-name-pattern',t,R+'test/set-aside.test.mjs'],capture_output=True,text=True,encoding='utf8')
  print(n,'KILLED' if r.returncode else 'SURVIVED',flush=True); open(f,'w',encoding='utf8',newline='').write(s)
r=subprocess.run(['node','--test','--test-name-pattern',"wrote back|erased|makes or|renamed|recorded start|in case|killed, or|starting a|a park|damaged or gone|notes its start",R+'test/set-aside.test.mjs'],capture_output=True); print('unchanged copy','passes' if r.returncode==0 else 'FAILS')
