import subprocess,shutil,sys,os
A='skills/autonomous/scripts/'
M=[
('at-was',A+'commit.mjs','${sha ? `The commit','${!sha ? `The commit'),
('rerun-any-commit',A+'commit.mjs','m?.sha ? m.sha === at : m?.parent && m.parent === git("rev-parse", "HEAD^") && m.tree === git("rev-parse", "HEAD^{tree}")','true'),
('no-tree-fallback',A+'commit.mjs',': m?.parent && m.parent',': false && m.parent'),
('lines-not-kept',A+'commit.mjs','for (const line of lines) console.log(line);',''),
('left-ignored',A+'set-aside.mjs',' && known[f].left === now.get(f)',''),
('from-ignored',A+'set-aside.mjs','known[f].from === blobs.get(f) && known[f].left','known[f].left'),
('model-ignored',A+'set-aside.mjs','return !actions.some(','return true || !actions.some('),
('base-ignored',A+'set-aside.mjs','...(base ? { base } : {})',''),
('v1-aside-none',A+'set-aside.mjs','catch (e) { files = [];','catch (e) { files = aside = [];'),
('no-copy',A+'set-aside.mjs','if (fs.existsSync(path.join(checkout, f))) keepCopy',' if (false) keepCopy'),
('putback-unmarked',A+'set-aside.mjs','rec.files[f].putBack = true','rec.files[f].x = true'),
('code-ignored',A+'start-record.mjs','from: edited ? null : prior','from: prior'),
('chain-ignored',A+'start-record.mjs','=== o.files[f] ? rec.files[f] : null;','=== 0 ? rec.files[f] : null;'),
('chain-any',A+'start-record.mjs','const prior = rec.files[f]?.left === o.files[f] ?','const prior = rec.files[f] ?'),
('dirty-as-clean',A+'start-record.mjs','if (blobs.has(f) && !differ.has(f))','if (blobs.has(f))'),
('dropped-count',A+'start-record.mjs','- 1 < n)','- 1 < 1)'),
('any-shape',A+'start-record.mjs','if (sound(rec))','if (rec)'),
('damaged-kept',A+'start-record.mjs','fs.renameSync(file, `${file}.damaged-${Date.now()}`)','0'),
('not-hands-off',A+'start-record.mjs',' && process.env.MENDIX_AUTONOMOUS_RUN) {',') {'),
('park-drops',A+'park.mjs','git("update-ref", ref, tip);',''),
('start-keeps',A+'start.mjs','`${ticket}-starts.json`, ',''),
('gate-second-look',A+'gate-result.mjs','fingerprint(cfg.checkout, await aside()) !== tree','fingerprint(cfg.checkout, own) !== tree'),
('apprun-no-after','skills/studio-pro-authoring/scripts/app-run.mjs','process.on("exit", () => record("after"))','0'),
('hook-open','hooks/guard-handlers.mjs','action === "run" && process.env.MENDIX_AUTONOMOUS_RUN','false'),
]
src=os.getcwd(); dst=sys.argv[1]
shutil.rmtree(dst,ignore_errors=True); shutil.copytree(src,dst)
subprocess.run(['git','init','-q',dst]);
names=[m[0] for m in M]
for n,f,a,b in M:
    if len(sys.argv)>2 and n not in sys.argv[2:]: continue
    p=os.path.join(dst,f); s=open(p,encoding='utf8',newline='').read(); assert s.count(a)==1,(n,s.count(a))
    open(p,'w',encoding='utf8',newline='').write(s.replace(a,b))
    r=subprocess.run(['node','--test','--test-reporter=spec','test/set-aside.test.mjs'],cwd=dst,capture_output=True,text=True,encoding='utf8')
    k=sorted({l.strip()[:90] for l in r.stdout.splitlines() if l.startswith('✖') and 'failing' not in l})
    print(n, 'killed '+' | '.join(k) if k else 'SURVIVED',flush=True)
    open(p,'w',encoding='utf8',newline='').write(s)
print('done')
