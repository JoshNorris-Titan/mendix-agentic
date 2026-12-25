// How the real checkout is: HEAD, branch, git status, refs, and a fingerprint of every file (path, size, mtime), .git included. Reads only.
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { execFileSync } from "node:child_process";
const dir=process.argv[2], g=(...a)=>execFileSync("git",["-C",dir,...a],{encoding:"utf8",env:{...process.env,GIT_OPTIONAL_LOCKS:"0"},maxBuffer:1e8}).trimEnd();
const sha=(t)=>crypto.createHash("sha256").update(t).digest("hex").slice(0,16);
const walk=(d,skip)=>{const out=[];(function w(x){for(const e of fs.readdirSync(x,{withFileTypes:true})){const p=path.join(x,e.name),r=path.relative(d,p);if(skip?.(r))continue;if(e.isDirectory())w(p);else{const s=fs.statSync(p);out.push(`${r}|${s.size}|${s.mtimeMs}`)}}})(d);return out.sort()};
const tree=walk(dir,(r)=>r===".git"),git=walk(path.join(dir,".git")), st=g("status","--porcelain=v1");
console.log(JSON.stringify({at:new Date().toISOString(),head:g("rev-parse","HEAD"),branch:g("symbolic-ref","--short","HEAD"),statusLines:st?st.split("\n").length:0,statusHash:sha(st),refsHash:sha(g("for-each-ref")),filesInTree:tree.length,treeFingerprint:sha(tree.join("\n")),filesInGit:git.length,gitFingerprint:sha(git.join("\n")),configHash:sha(fs.readFileSync(path.join(dir,".git/config"))),openLock:fs.readdirSync(dir).some(f=>f.endsWith(".mpr.lock"))},null,1));
