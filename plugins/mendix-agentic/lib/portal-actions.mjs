// The fixed list of what the suite may ask Mendix's Portal (SPB-265). lib/portal.mjs sends nothing that isn't here.
//
// An action:
//   title     plain words, for Josh
//   risk      "read" or "change"
//   scope     "app" (the project's own app), "env" (one of its environments) or "company" (no app in it); "new", for a change only: it makes a project, so there is no app yet
//   method    GET for a read; a change names its own
//   url       "<service>:<path>"; {app} the app's ID, {sub} its subdomain, {env} the environment's name, {envId} its ID and
//             {day} are filled by the connection or from `args`; every value is checked, then URL-encoded
//   args      { name: { pattern, required, default } } the caller may give; anything else is refused
//   pages     { rows, key }, a read only: its answer comes in pages. Without an offset every page is read and given as one answer: `rows` is the
//             list in it, `key` what tells two of its rows apart, undefined for one without a number. A list that is too long says so in `more` (lib/portal.mjs, everyPage)
//   look      (t, values) => the answer, for a read of several requests: it has `parts` instead of method and url, and those may only look
//   query     (values) => object, optional; body: (values) => object, a change's only
// A change also has:
//   destroys  true when it destroys data; access: true when it changes what people may do
//   says      (values) => the lines Josh is shown: exactly what will change
//   check     (get, values) => { ok, line }: reads the result back afterwards. Required.
// Josh's own request is needed for every change to Production or the whole company, and every one that destroys data or changes
// people's access (SPB-263; lib/portal.mjs needsYes).
//
// A change of more than one request has, instead of method, url, body and check (lib/portal-deploy.mjs):
//   prepare   (t, values, env, production) => the facts it is shown and run by; `args` in them replace the caller's, and
//             `env` in them is the environment a yes is worked out for, `yes` a reason of its own to ask
//   steps     (t, values, env, facts) => { ok, line }; parts: the ids of the "part" entries it may send
// A "part" is one request of such a change. It can't be read, planned or run by itself.
//
//   final     true when it can't be undone: Josh is shown it and says yes first. His request alone isn't enough (lib/portal-yes.mjs).
//             `final` in the facts of prepare does the same, and so does a change to Josh's own access (self, holds; null when that can't be told): he may not get it back
//   named     true when the `name` in its facts is the project's own, for the plan's "Where" (all of PROJECT)
//   whole     on a part: its answer comes as { status, json }
//   onProduction  why a yes is needed on Production, when it isn't "it changes Production"
//
import { BACKUP_NOTE, BRANCH, COMMIT, PACKAGE, VERSION, buildSays, deploySays, describeBuild, prepareBuild, prepareDeploy, runBuild, runDeploy } from "./portal-deploy.mjs";
import { BEFORE_EMPTY, BEFORE_RESTORE, COMMENT, SNAPSHOT, WHICH, deleteSays, downloadSays, emptySays, makeSays, prepareDelete, prepareDownload, prepareEmpty, prepareMake, prepareRestore, restoreSays, runDelete, runDownload, runEmpty, runMake, runRestore } from "./portal-backups.mjs";
import * as project from "./portal-project.mjs";
import { findPerson } from "./portal-person.mjs";
import { COMPANY_READS } from "./portal-company.mjs";
import * as E from "./portal-environment.mjs";
import { FROM, NUMBER, OFFSET, STORY, epicSays, feedbackShown, prepareEpic, prepareStatus, prepareStories, prepareStoryChange, prepareTasks, runEpic, runStatus, runStories, runStoryChange, runTasks, statusSays, storiesBody, storiesSay, storyBody, storyChangeSays, tasksBody, tasksSay, unpack } from "./portal-feedback.mjs";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const yesterday = () => new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const read = (title, scope, url, more = {}) => ({ title, risk: "read", scope, method: "GET", url, ...more });
const part = (title, scope, method, url, more = {}) => ({ title, risk: "part", scope, method, url, ...more });
const given = (...names) => Object.fromEntries(names.map((n) => [n, { required: true }]));
const ENV = "deploy1:/apps/{sub}/environments/{env}", SNAPSHOTS = "deploy2:/apps/{app}/environments/{envId}/snapshots";

// The project itself (SPB-269): lib/portal-project.mjs
const id = (x) => ((typeof x === "string" && x) || typeof x === "number" ? String(x) : undefined);   // what may be a number at Mendix
const PAGE = { offset: { pattern: /^\d{1,5}$/ } }, paged = (v) => ({ limit: 100, offset: v.offset }), RIGHTS = Object.keys(project.RIGHTS);
const PROJECT = {
  "roles": read("The company's project roles", "company", "projects:/accounts/{account}/roles", { args: { account: { pattern: /^[\w-]{1,100}$/, required: true }, ...PAGE }, query: paged, pages: { rows: "items", key: (x) => id(x.roleId) } }),
  "person-projects": read("The projects someone is on", "company", "projects:/users/{user}/projects", { args: { user: { pattern: project.PERSON, required: true }, ...PAGE }, query: paged, pages: { rows: "items", key: (x) => id(x.projectId) } }),
  "person-find": { title: "Find someone's Mendix number by name", risk: "read", scope: "company", look: findPerson, args: { person: { pattern: project.PERSON, required: true } }, parts: ["my-apps", "person-members"] },
  "person-members": part("The members of one of Josh's projects", "company", "GET", "projects:/projects/{project}/members", { args: { ...given("project"), offset: {} }, query: paged, pages: { rows: "items", key: (x) => id(x.userId) } }),
  "member-add": { title: "Add someone to the team", risk: "change", scope: "app", access: true, prepare: project.prepareAdd, says: project.addSays, steps: project.runAdd,
    args: { person: { pattern: SNAPSHOT, required: true }, name: { pattern: project.PERSON, required: true }, role: { pattern: project.ROLE, required: true } }, parts: ["member-new"] },
  "member-remove": { title: "Remove someone from the team", risk: "change", scope: "app", access: true, prepare: project.prepareRemove, says: project.removeSays, steps: project.runRemove,
    args: { person: { pattern: project.PERSON, required: true } }, parts: ["member-gone"] },
  "member-role": { title: "Change someone's role", risk: "change", scope: "app", access: true, prepare: project.prepareRole, says: project.roleSays, steps: project.runRole,
    args: { person: { pattern: project.PERSON, required: true }, role: { pattern: project.ROLE, required: true } }, parts: ["member-change"] },
  "rights": { title: "Change what someone may do on an environment", risk: "change", scope: "env", access: true, prepare: project.prepareRights, says: project.rightsSays, steps: project.runRights,
    args: { person: { pattern: project.EMAIL, required: true }, ...Object.fromEntries(RIGHTS.map((k) => [k, { pattern: project.YES_NO }])) }, parts: ["rights-change"] },
  "technical-contact": { title: "Change the technical contact", risk: "change", scope: "app", access: true, prepare: project.prepareContact, says: project.contactSays, steps: project.runContact,
    args: { person: { pattern: project.EMAIL, required: true } }, parts: ["contact-change"] },
  "create": { title: "Make a new project", risk: "change", scope: "new", prepare: project.prepareCreate, says: project.createSays, steps: project.runCreate,
    args: { name: { pattern: project.NAME, required: true }, description: { pattern: project.ABOUT }, free: { pattern: project.YES_NO, default: "no" } },
    parts: ["company", "company-projects", "my-apps", "create-start", "create-job", "new-project", "new-hosting", "free-app"] },
  "project-delete": { title: "Delete the project", risk: "change", scope: "app", destroys: true, final: true, prepare: project.prepareGone, says: project.goneSays, steps: project.runGone, parts: ["project-gone"] },

  "member-new": part("Add to the team", "app", "POST", "projects:/projects/{app}/members", { args: given("person", "role"), body: (v) => ({ memberId: v.person, roleId: v.role }), whole: true }),
  "member-gone": part("Remove from the team", "app", "DELETE", "projects:/projects/{app}/members/{person}", { args: given("person") }),
  "member-change": part("Change the role", "app", "PATCH", "projects:/projects/{app}/members/{person}", { args: given("person", "role"), body: (v) => ({ attributes: [{ key: "roleId", value: v.role }] }) }),
  "rights-change": part("Change the permissions", "env", "PATCH", "cloud4:/apps/{app}/environments/{envId}/permissions", { args: { ...given("person"), ...Object.fromEntries(RIGHTS.map((k) => [k, {}])) },
    body: (v) => ({ permissions: [{ member: { userId: v.person }, ...Object.fromEntries(RIGHTS.filter((k) => v[k] !== undefined).map((k) => [project.RIGHTS[k][0], v[k] === "true"])) }] }) }),
  "contact-change": part("Change the technical contact", "app", "PATCH", "cloud4:/apps/{app}", { args: given("person"), body: (v) => ({ technicalContact: { userId: v.person } }) }),
  "project-gone": part("Delete the project", "app", "DELETE", "projects:/projects/{app}", { minutes: 5 }),
  // making a project: none of these has the app's number in it, and {project} is only ever the one just made
  "company": part("The company", "company", "GET", "projects:/projects"),
  "company-projects": part("The company's projects", "company", "GET", "projects:/accounts/{account}/projects", { args: given("account", "offset"), query: paged }),
  "my-apps": part("Apps in Mendix's cloud", "company", "GET", "cloud4:/apps", { args: { offset: {} }, query: paged, pages: { rows: "apps", key: (x) => id(x.id) } }),
  "create-start": part("Ask for the project", "company", "POST", "projects:/projects", { args: { ...given("name"), description: {} }, body: (v) => ({ name: v.name, summary: v.description }), minutes: 4 }),
  "create-job": part("How making it is going", "company", "GET", "projects:/projects/jobs/{job}", { args: given("job") }),
  "new-project": part("The new project", "company", "GET", "projects:/projects/{project}", { args: given("project") }),
  "new-hosting": part("The new project's hosting", "company", "GET", "cloud4:/apps/{project}", { args: given("project") }),
  "free-app": part("Make the free environment", "company", "POST", "deploy1:/apps", { args: given("project"), body: (v) => ({ ProjectId: v.project }), minutes: 4 }),
};
for (const a of Object.values(PROJECT)) if (a.risk === "change") a.named = true;

export const ACTIONS = {
  "project": read("Project details and roles", "app", "projects:/projects/{app}"),
  "team": read("Team members", "app", "projects:/projects/{app}/members", { args: { offset: { pattern: /^\d{1,5}$/ } }, query: (v) => ({ limit: 100, offset: v.offset }), pages: { rows: "items", key: (x) => id(x.userId) && `${x.userId} ${x.assignmentSource}` } }),
  "cloud-app": read("The app's hosting", "app", "cloud4:/apps/{app}"),
  "environments": read("Environments and what each runs", "app", "cloud4:/apps/{app}/environments", { query: () => ({ expand: "package" }) }),
  "repository": read("Code repository", "app", "repository:/repositories/{app}/info"),
  "branches": read("Branches", "app", "repository:/repositories/{app}/branches", { query: () => ({ limit: 50 }) }),
  "packages": read("Deployment packages", "app", "deploy1:/apps/{sub}/packages"),
  "webhooks": read("Webhooks", "app", "webhooks:/apps/{app}/webhooks", { args: { cursor: { pattern: /^[\w.~+/=-]{1,300}$/ } }, query: (v) => ({ cursor: v.cursor }) }),
  "stories": read("Mendix stories", "app", "epics:/projects/{app}/stories"),
  "feedback": read("App feedback", "app", "feedback:/feedback-items", { show: feedbackShown, query: (v) => ({ projectId: v.app, limit: 50 }) }),
  "settings": read("Constants, scheduled events and runtime settings", "env", "deploy1:/apps/{sub}/environments/{env}/settings"),
  "environment": read("Environment status", "env", "deploy1:/apps/{sub}/environments/{env}"),
  "tags": read("Environment tags", "env", "deploy1:/apps/{sub}/environments/{env}/tags"),
  "logs": read("Logs", "env", "deploy1:/apps/{sub}/environments/{env}/logs/{day}", { args: { day: { pattern: DAY, default: yesterday } } }),
  "backups": read("Backup list", "env", "deploy2:/apps/{app}/environments/{envId}/snapshots", { args: { offset: { pattern: /^\d{1,5}$/, default: "0" } }, query: (v) => ({ limit: 100, offset: v.offset }) }),
  "restore": read("How a restore is going", "env", "deploy2:/apps/{app}/environments/{envId}/restores/{restore}", { args: { restore: { pattern: SNAPSHOT, required: true } } }),
  "permissions": read("Who may do what", "env", "cloud4:/apps/{app}/environments/{envId}/permissions", { args: { offset: { pattern: /^\d{1,5}$/ } }, query: (v) => ({ limit: 100, offset: v.offset }), pages: { rows: "permissions", key: (x) => id(x.member?.userId)?.toLowerCase() } }),
  ...COMPANY_READS,   // the Catalog, project categories and the audit log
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
  "backup-delete": { title: "Delete a backup", risk: "change", scope: "env", destroys: true, final: true, prepare: prepareDelete, says: deleteSays, steps: runDelete,
    args: { backup: { pattern: SNAPSHOT, required: true } }, parts: ["backup-remove"] },
  "empty": { title: "Empty an environment", risk: "change", scope: "env", destroys: true, final: true, prepare: prepareEmpty, says: emptySays, steps: runEmpty,
    parts: ["backup-before-empty", "backup", "stop", "clean", "start", "start-status", "status"] },
  ...PROJECT,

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
  "webhook-delete": { title: "Delete a webhook", risk: "change", scope: "app", final: true, prepare: E.prepareHookDelete, says: E.hookDeleteSays, steps: E.runHookDelete, parts: ["webhook-remove"],
    args: { webhook: { pattern: E.HOOK, required: true } } },
  "settings-write": part("Change the settings", "env", "POST", `${ENV}/settings`, { args: given("body"), body: (v) => JSON.parse(v.body), minutes: 3 }),
  "scale-write": part("Scale", "env", "POST", `${ENV}/scale`, { args: given("instances", "memory"), body: (v) => ({ Instances: Number(v.instances), MemoryPerInstance: Number(v.memory) }), minutes: 5 }),
  "tag-write": part("Set the tag", "env", "POST", `${ENV}/tags`, { args: given("tag"), body: (v) => ({ Tag: v.tag }) }),
  "tag-remove-one": part("Remove the tag", "env", "DELETE", `${ENV}/tags`, { args: given("tag"), body: (v) => ({ Tag: v.tag }) }),
  "webhook": part("Webhook", "app", "GET", "webhooks:/apps/{app}/webhooks/{webhook}", { args: given("webhook") }),
  "webhook-new": part("Make the webhook", "app", "POST", "webhooks:/apps/{app}/webhooks", { args: given("body"), body: (v) => JSON.parse(v.body) }),
  "webhook-write": part("Change the webhook", "app", "PUT", "webhooks:/apps/{app}/webhooks/{webhook}", { args: given("webhook", "body"), body: (v) => JSON.parse(v.body) }),
  "webhook-remove": part("Delete the webhook", "app", "DELETE", "webhooks:/apps/{app}/webhooks/{webhook}", { args: given("webhook") }),

  // Feedback and Mendix's own board (SPB-270, lib/portal-feedback.mjs). `locked`: the address has no app in it, so its ID comes only
  // from this app's own list. `file`: the answer is a file (portal.file), not data.
  "feedback-list": read("App feedback, a page", "app", "feedback:/feedback-items", { show: feedbackShown, args: { offset: { pattern: OFFSET, required: true } }, query: (v) => ({ projectId: v.app, limit: 100, offset: v.offset }) }),
  "epics": read("Mendix epics", "app", "epics:/projects/{app}/epics", { args: { offset: { pattern: OFFSET, default: "0" } }, query: (v) => ({ limit: 100, offset: v.offset }) }),
  "story-list": read("Mendix stories, a page", "app", "epics:/projects/{app}/stories", { args: { offset: { pattern: OFFSET, required: true } }, query: (v) => ({ limit: 100, offset: v.offset }) }),
  "story": read("One Mendix story", "app", "epics:/projects/{app}/stories/{story}", { args: { story: { pattern: STORY, required: true } } }),
  "tasks": read("The tasks of a Mendix story", "app", "epics:/projects/{app}/stories/{story}/tasks", { args: { story: { pattern: STORY, required: true } } }),
  "story-statuses": read("Statuses on the Mendix board", "app", "epics:/projects/{app}/statuses"),
  "labels": read("Labels on the Mendix board", "app", "epics:/projects/{app}/labels", { args: { offset: { pattern: OFFSET, default: "0" } }, query: (v) => ({ limit: 100, offset: v.offset }) }),
  "feedback-status": { title: "Change the status of app feedback", risk: "change", scope: "app", prepare: prepareStatus, says: statusSays, steps: runStatus,
    args: { number: { pattern: NUMBER, required: true }, status: { required: true } }, parts: ["feedback-set-status"] },
  "story-create": { title: "Add stories to the Mendix board", risk: "change", scope: "app", prepare: prepareStories, says: storiesSay, steps: runStories,
    args: { title: {}, description: {}, type: {}, points: {}, level: {}, file: {}, content: {}, feedback: { pattern: FROM } }, parts: ["story-new"] },
  "story-change": { title: "Change a story on the Mendix board", risk: "change", scope: "app", prepare: prepareStoryChange, says: storyChangeSays, steps: runStoryChange,
    args: { story: { pattern: STORY, required: true }, title: {}, description: {}, type: {}, points: {}, level: {}, status: {}, file: {}, content: {}, feedback: { pattern: FROM } }, parts: ["story-set"] },
  "task-create": { title: "Add tasks to a story on the Mendix board", risk: "change", scope: "app", prepare: prepareTasks, says: tasksSay, steps: runTasks,
    args: { story: { pattern: STORY, required: true }, title: {}, done: {}, file: {}, content: {}, feedback: { pattern: FROM } }, parts: ["task-new"] },
  "epic-create": { title: "Add an epic to the Mendix board", risk: "change", scope: "app", prepare: prepareEpic, says: epicSays, steps: runEpic,
    args: { name: {}, objective: {}, labels: {}, file: {}, content: {}, feedback: { pattern: FROM } }, parts: ["epic-new"] },
  "feedback-screenshot": part("A feedback screenshot", "app", "GET", "feedback:/feedback-items/{feedback}/screenshot", { args: given("feedback"), locked: true, file: true }),
  "feedback-set-status": part("Change the status", "app", "PATCH", "feedback:/feedback-items/{feedback}", { args: given("feedback", "status"), locked: true, body: (v) => ({ status: v.status }) }),
  "story-new": part("Add the stories", "app", "POST", "epics:/projects/{app}/stories", { args: given("content"), body: storiesBody }),
  "story-set": part("Change the story", "app", "PATCH", "epics:/projects/{app}/stories/{story}", { args: given("story", "content"), body: storyBody }),
  "task-new": part("Add the tasks", "app", "POST", "epics:/projects/{app}/stories/{story}/tasks", { args: given("story", "content"), body: tasksBody }),
  "epic-new": part("Add the epic", "app", "POST", "epics:/projects/{app}/epics", { args: given("content"), body: unpack }),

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
  categories: "https://categories-api.home.mendix.com/v1",
  marketplace: "https://marketplace-api.mendix.com/v1",
  certificates: "https://api.home.mendix.com/v1",
};
