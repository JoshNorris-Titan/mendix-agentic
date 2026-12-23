// Run from the repository root of the release branch: leaves SPB-267 (backups) out of the release. Reverted when the restore trial has worked.
import fs from "node:fs";
const R="plugins/mendix-agentic/";
const edit=(f,pairs)=>{let s=fs.readFileSync(R+f,"utf8");for(const [a,c] of pairs){const hit=a instanceof RegExp?a.test(s):s.includes(a);if(!hit)throw new Error(f+": not found: "+a);s=s.replace(a,()=>c);}fs.writeFileSync(R+f,s);};
for(const f of ["skills/cloud-backups/SKILL.md","lib/portal-backups.mjs","test/portal-backups.test.mjs"])fs.rmSync(R+f);
if(fs.existsSync(R+"skills/cloud-backups")&&!fs.readdirSync(R+"skills/cloud-backups").length)fs.rmdirSync(R+"skills/cloud-backups");
edit("lib/portal-actions.mjs",[
 [/import \{ BEFORE_EMPTY[^\n]*portal-backups\.mjs";\r?\n/,""],
 ["import { BACKUP_NOTE, BRANCH, COMMIT, PACKAGE, VERSION,","import { BACKUP_NOTE, BRANCH, COMMIT, PACKAGE, UUID as SNAPSHOT, VERSION,"],
 ...["backup-new","backup-before-restore","backup-before-empty","backup-remove","archive-start","archive","clean"].map((x)=>[new RegExp('  "'+x+'": part\\([^\\n]*\\n'),""]),
 [/  "restore-start": part\([\s\S]*?(?=  "[a-z-]+": part\(|  "clean")/,""],
 [/  "backup-make": \{[\s\S]*?(?=  \.\.\.PROJECT,)/,""],
]);
edit("README.md",[[/`cloud-backups`\r?\n  \(makes, downloads[^\n]*?\), (?=`cloud-environment`)/,""],["since 3.4.0 backups, environments and the project itself","since 3.4.0 environments and the project itself"]]);
edit("skills/cloud-deploy/SKILL.md",[["Restoring data is `cloud-backups`.","Restoring data is Josh's, in the Portal."],["Production's data (`cloud-backups`) does","Production's data does"],["undoes data (`cloud-backups`).","undoes data, and that is Josh's, in the Portal."]]);
edit("skills/cloud-environment/SKILL.md",[["Production's data (`cloud-backups`) asks","Production's data asks"]]);
edit("skills/portal-access/reference/scopes.md",[[/\| Backups \(cloud-backups\)[^\n]*\n/,""]]);
edit("skills/portal-access/SKILL.md",[["backups: make, download, restore, delete, and emptying an environment (`cloud-backups`), ",""]]);
edit("skills/portal-project/SKILL.md",[["an app's data (`cloud-backups`).","an app's data."]]);
edit("test/portal.test.mjs",[[' "backup-make", "backup-download", "backup-restore", "backup-delete", "empty",',""]]);

edit("skills/release-runbook/SKILL.md",[
 [/environment, and never suggest it\. The one exception:[\s\S]*?with the yes he types\. No secrets/,"environment. No secrets"],
 [", backups `mendix-agentic:cloud-backups`,",","]]);

edit("skills/cloud-deploy/SKILL.md",[[" or restoring data (cloud-backups)."," or restoring data (Josh does that in the Portal)."]]);
edit("lib/portal-deploy.mjs",[["// Backup, stop and start, shared with lib/portal-backups.mjs.","// Backup, stop and start, shared with lib/portal-environment.mjs."]]);
