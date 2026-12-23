// The fixed list of what the suite may ask Mendix's Portal (SPB-265). lib/portal.mjs sends nothing that isn't here.
//
// An action:
//   title     plain words, for Josh
//   risk      "read" or "change"
//   scope     "app" (the project's own app), "env" (one of its environments) or "company" (no app in it)
//   method    GET for a read; a change names its own
//   url       "<service>:<path>"; {app} the app's ID, {sub} its subdomain, {env} the environment's name, {envId} its ID and
//             {day} are filled by the connection or from `args`; every value is checked, then URL-encoded
//   args      { name: { pattern, required, default } } the caller may give; anything else is refused
//   query     (values) => object, optional; body: (values) => object, a change's only
// A change also has:
//   destroys  true when it destroys data; access: true when it changes what people may do
//   says      (values) => the lines Josh is shown: exactly what will change
//   check     (get, values) => { ok, line }: reads the result back afterwards. Required.
// Josh is asked for every change to Production or the whole company, and every one that destroys data or changes
// people's access (SPB-263; lib/portal.mjs needsYes).
//
// A change of more than one request has, instead of method, url, body and check (lib/portal-deploy.mjs):
//   prepare   (t, values, env, production) => the facts it is shown and run by; `args` in them replace the caller's, and
//             `env` in them is the environment a yes is worked out for, `yes` a reason of its own to ask
//   steps     (t, values, env, facts) => { ok, line }; parts: the ids of the "part" entries it may send
// A "part" is one request of such a change. It can't be read, planned or run by itself.
//
//   onProduction  why a yes is needed on Production, when it isn't "it changes Production"
//
// Still to come: the team (SPB-269).
import { BACKUP_NOTE, BRANCH, COMMIT, PACKAGE, VERSION, buildSays, deploySays, describeBuild, prepareBuild, prepareDeploy, runBuild, runDeploy } from "./portal-deploy.mjs";
import { BEFORE_EMPTY, BEFORE_RESTORE, COMMENT, SNAPSHOT, WHICH, deleteSays, downloadSays, emptySays, makeSays, prepareDelete, prepareDownload, prepareEmpty, prepareMake, prepareRestore, restoreSays, runDelete, runDownload, runEmpty, runMake, runRestore } from "./portal-backups.mjs";
import * as E from "./portal-environment.mjs";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const yesterday = () => new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const read = (title, scope, url, more = {}) => ({ title, risk: "read", scope, method: "GET", url, ...more });
const part = (title, scope, method, url, more = {}) => ({ title, risk: "part", scope, method, url, ...more });
const given = (...names) => Object.fromEntries(names.map((n) => [n, { required: true }]));
const ENV = "deploy1:/apps/{sub}/environments/{env}", SNAPSHOTS = "deploy2:/apps/{app}/environments/{envId}/snapshots";

export const ACTIONS = {
  "project": read("Project details and roles", "app", "projects:/projects/{app}"),
  "team": read("Team members", "app", "projects:/projects/{app}/members"),
  "cloud-app": read("The app's hosting", "app", "cloud4:/apps/{app}"),
  "environments": read("Environments and what each runs", "app", "cloud4:/apps/{app}/environments", { query: () => ({ expand: "package" }) }),
  "repository": read("Code repository", "app", "repository:/repositories/{app}/info"),
  "branches": read("Branches", "app", "repository:/repositories/{app}/branches", { query: () => ({ limit: 50 }) }),
  "packages": read("Deployment packages", "app", "deploy1:/apps/{sub}/packages"),
  "webhooks": read("Webhooks", "app", "webhooks:/apps/{app}/webhooks", { args: { cursor: { pattern: /^[\w.~+/=-]{1,300}$/ } }, query: (v) => ({ cursor: v.cursor }) }),
  "stories": read("Mendix stories", "app", "epics:/projects/{app}/stories"),
  "feedback": read("App feedback", "app", "feedback:/feedback-items", { query: (v) => ({ projectId: v.app, limit: 50 }) }),
  "settings": read("Constants, scheduled events and runtime settings", "env", "deploy1:/apps/{sub}/environments/{env}/settings"),
  "environment": read("Environment status", "env", "deploy1:/apps/{sub}/environments/{env}"),
  "tags": read("Environment tags", "env", "deploy1:/apps/{sub}/environments/{env}/tags"),
  "logs": read("Logs", "env", "deploy1:/apps/{sub}/environments/{env}/logs/{day}", { args: { day: { pattern: DAY, default: yesterday } } }),
  "backups": read("Backup list", "env", "deploy2:/apps/{app}/environments/{envId}/snapshots", { args: { offset: { pattern: /^\d{1,5}$/, default: "0" } }, query: (v) => ({ limit: 100, offset: v.offset }) }),
  "restore": read("How a restore is going", "env", "deploy2:/apps/{app}/environments/{envId}/restores/{restore}", { args: { restore: { pattern: SNAPSHOT, required: true } } }),
  "permissions": read("Who may do what", "env", "cloud4:/apps/{app}/environments/{envId}/permissions"),
  "audit-log": read("Company audit log", "company", "audit:/logs", { query: () => ({ limit: 50 }) }),
  "catalog": read("Company Catalog", "company", "catalog:/registration/v5/applications"),
  "marketplace": read("Marketplace", "company", "marketplace:/content", { query: () => ({ limit: 1 }) }),
  "certificates": read("Company certificates", "company", "certificates:/certificates", { query: () => ({ limit: 1 }) }),

  "build": { title: "Build a package", risk: "change", scope: "app", prepare: prepareBuild, says: buildSays, steps: runBuild,
    args: { branch: { pattern: BRANCH, default: "main" }, commit: { pattern: COMMIT, default: "latest" }, version: { pattern: VERSION } },
    parts: ["branch", "commits", "build-start", "package"] },
  "deploy": { title: "Deploy a build", risk: "change", scope: "env", prepare: prepareDeploy, says: deploySays, steps: runDeploy,
    args: { package: { pattern: PACKAGE, required: true } },
    parts: ["backup-start", "backup", "transport", "stop", "start", "start-status", "status"] },
  "backup-make": { title: "Make a backup", risk: "change", scope: "env", prepare: prepareMake, says: makeSays, steps: runMake,
    args: { comment: { pattern: COMMENT, default: "Made on request" } }, parts: ["backup-new", "backup"] },
  "backup-download": { title: "Download a backup", risk: "change", scope: "env", prepare: prepareDownload, says: downloadSays, steps: runDownload,
    onProduction: "it may put real people's data in a file on this machine",
    args: { backup: { pattern: WHICH, default: "latest" }, content: { pattern: /^(all|database)$/, default: "all" } }, parts: ["archive-start", "archive"] },
  "backup-restore": { title: "Restore a backup", risk: "change", scope: "env", destroys: true, prepare: prepareRestore, says: restoreSays, steps: runRestore,
    args: { backup: { pattern: WHICH, required: true }, from: { pattern: /^[^\r\n]{1,100}$/ }, content: { pattern: /^(all|database)$/, default: "all" } },
    parts: ["backup-before-restore", "backup", "stop", "restore-start", "start", "start-status", "status"] },
  "backup-delete": { title: "Delete a backup", risk: "change", scope: "env", destroys: true, prepare: prepareDelete, says: deleteSays, steps: runDelete,
    args: { backup: { pattern: SNAPSHOT, required: true } }, parts: ["backup-remove"] },
  "empty": { title: "Empty an environment", risk: "change", scope: "env", destroys: true, prepare: prepareEmpty, says: emptySays, steps: runEmpty,
    parts: ["backup-before-empty", "backup", "stop", "clean", "start", "start-status", "status"] },

  // an environment and the webhooks (lib/portal-environment.mjs, SPB-268)
  "settings-change": { title: "Change settings", risk: "change", scope: "env", prepare: E.prepareSettings, says: E.settingsSays, steps: E.runSettings, parts: ["settings-write", "status"],
    args: { constant: { pattern: E.NAME }, event: { pattern: E.NAME }, setting: { pattern: E.NAME }, value: { pattern: E.VALUE }, "value-from": { pattern: E.FILE }, remove: { pattern: E.YES }, changes: { pattern: E.FILE } } },
  "app-start": { title: "Start the app", risk: "change", scope: "env", prepare: E.prepareStart, says: E.startSays, steps: E.runStart, parts: ["start", "start-status", "status"] },
  "app-stop": { title: "Stop the app", risk: "change", scope: "env", prepare: E.prepareStop, says: E.stopSays, steps: E.runStop, parts: ["stop", "status"] },
  "app-restart": { title: "Restart the app", risk: "change", scope: "env", prepare: E.prepareRestart, says: E.restartSays, steps: E.runRestart, parts: ["stop", "start", "start-status", "status"] },
  "scale": { title: "Scale an environment", risk: "change", scope: "env", prepare: E.prepareScale, says: E.scaleSays, steps: E.runScale, parts: ["scale-write", "status"],
    args: { instances: { pattern: E.INSTANCES }, memory: { pattern: E.MEMORY } } },
  "tag-set": { title: "Set a tag", risk: "change", scope: "env", prepare: E.prepareTagSet, says: E.tagSetSays, steps: E.runTagSet, parts: ["tag-write"], args: { tag: { pattern: E.TAG, required: true } } },
  "tag-remove": { title: "Remove a tag", risk: "change", scope: "env", prepare: E.prepareTagRemove, says: E.tagRemoveSays, steps: E.runTagRemove, parts: ["tag-remove-one"], args: { tag: { pattern: E.TAG, required: true } } },
  "webhook-make": { title: "Make a webhook", risk: "change", scope: "app", prepare: E.prepareHookNew, says: E.hookNewSays, steps: E.runHookNew, parts: ["webhook-new", "webhook"],
    args: { ...E.HOOK_ARGS, name: { pattern: E.HOOK_NAME, required: true }, events: { pattern: E.EVENTS, required: true } } },
  "webhook-change": { title: "Change a webhook", risk: "change", scope: "app", prepare: E.prepareHookChange, says: E.hookChangeSays, steps: E.runHookChange, parts: ["webhook", "webhook-write"],
    args: { webhook: { pattern: E.HOOK, required: true }, ...E.HOOK_ARGS } },
  "webhook-delete": { title: "Delete a webhook", risk: "change", scope: "app", prepare: E.prepareHookDelete, says: E.hookDeleteSays, steps: E.runHookDelete, parts: ["webhook-remove"],
    args: { webhook: { pattern: E.HOOK, required: true } } },
  "settings-write": part("Change the settings", "env", "POST", `${ENV}/settings`, { args: given("body"), body: (v) => JSON.parse(v.body), minutes: 3 }),
  "scale-write": part("Scale", "env", "POST", `${ENV}/scale`, { args: given("instances", "memory"), body: (v) => ({ Instances: Number(v.instances), MemoryPerInstance: Number(v.memory) }), minutes: 5 }),
  "tag-write": part("Set the tag", "env", "POST", `${ENV}/tags`, { args: given("tag"), body: (v) => ({ Tag: v.tag }) }),
  "tag-remove-one": part("Remove the tag", "env", "DELETE", `${ENV}/tags`, { args: given("tag"), body: (v) => ({ Tag: v.tag }) }),
  "webhook": part("Webhook", "app", "GET", "webhooks:/apps/{app}/webhooks/{webhook}", { args: given("webhook") }),
  "webhook-new": part("Make the webhook", "app", "POST", "webhooks:/apps/{app}/webhooks", { args: given("body"), body: (v) => JSON.parse(v.body) }),
  "webhook-write": part("Change the webhook", "app", "PUT", "webhooks:/apps/{app}/webhooks/{webhook}", { args: given("webhook", "body"), body: (v) => JSON.parse(v.body) }),
  "webhook-remove": part("Delete the webhook", "app", "DELETE", "webhooks:/apps/{app}/webhooks/{webhook}", { args: given("webhook") }),

  "branch": part("Branch", "app", "GET", "repository:/repositories/{app}/branches/{branch}", { args: given("branch") }),
  "commits": part("Commits", "app", "GET", "repository:/repositories/{app}/branches/{branch}/commits", { args: { ...given("branch"), cursor: {} }, query: (v) => ({ limit: 100, cursor: v.cursor }) }),
  "package": part("Package", "app", "GET", "deploy1:/apps/{sub}/packages/{package}", { args: given("package") }),
  "build-start": part("Start the build", "app", "POST", "deploy1:/apps/{sub}/packages", { args: given("branch", "commit", "version"),
    body: (v) => ({ Branch: v.branch === "main" ? "main" : `branches/${v.branch}`, Revision: v.commit, Version: v.version, Description: describeBuild(v) }) }),
  "backup-start": part("Start the backup", "env", "POST", SNAPSHOTS, { body: () => ({ comment: BACKUP_NOTE }) }),
  "backup-new": part("Start the backup", "env", "POST", SNAPSHOTS, { args: given("comment"), body: (v) => ({ comment: v.comment }) }),
  "backup-before-restore": part("Start the backup", "env", "POST", SNAPSHOTS, { body: () => ({ comment: BEFORE_RESTORE }) }),
  "backup-before-empty": part("Start the backup", "env", "POST", SNAPSHOTS, { body: () => ({ comment: BEFORE_EMPTY }) }),
  "backup-remove": part("Delete the backup", "env", "DELETE", `${SNAPSHOTS}/{snapshot}`, { args: given("snapshot"), minutes: 5 }),
  "archive-start": part("Prepare the download", "env", "POST", `${SNAPSHOTS}/{snapshot}/archives`, { args: given("snapshot", "type"), query: (v) => ({ data_type: v.type }), body: () => ({}) }),
  "archive": part("The download", "env", "GET", `${SNAPSHOTS}/{snapshot}/archives/{archive}`, { args: given("snapshot", "archive") }),
  "restore-start": part("Start the restore", "env", "POST", "deploy2:/apps/{app}/environments/{envId}/restores", { args: { ...given("snapshot"), dbOnly: {} },
    query: (v) => ({ source_snapshot_id: v.snapshot, db_only: v.dbOnly }), body: () => ({}), minutes: 5 }),
  "clean": part("Empty the environment", "env", "POST", `${ENV}/clean`, { body: () => ({}), minutes: 30 }),
  "backup": part("Backup", "env", "GET", `${SNAPSHOTS}/{snapshot}`, { args: given("snapshot") }),
  "transport": part("Copy the build", "env", "POST", `${ENV}/transport`, { args: given("package"), body: (v) => ({ PackageId: v.package }) }),
  "stop": part("Stop the app", "env", "POST", `${ENV}/stop`, { body: () => ({}), minutes: 5 }),
  "start": part("Start the app", "env", "POST", `${ENV}/start`, { body: () => ({ AutoSyncDb: true }), minutes: 5 }),
  "start-status": part("Start", "env", "GET", `${ENV}/start/{job}`, { args: given("job") }),
  "status": part("Environment", "env", "GET", ENV),
};

export const SERVICES = {
  deploy1: "https://deploy.mendix.com/api/1",
  deploy2: "https://deploy.mendix.com/api/v2",
  cloud4: "https://cloud.home.mendix.com/api/v4",
  projects: "https://projects-api.home.mendix.com/v2",
  repository: "https://repository.api.mendix.com/v1",
  webhooks: "https://webhook-portal.home.mendix.com/api/v1",
  epics: "https://epics-api.mendix.com/v1",
  feedback: "https://feedback-api.mendix.com/v2",
  audit: "https://audit-api-prod.datalab.mendix.com/v1",
  catalog: "https://catalog.mendix.com/rest",
  marketplace: "https://marketplace-api.mendix.com/v1",
  certificates: "https://api.home.mendix.com/v1",
};
