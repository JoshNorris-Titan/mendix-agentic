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
// Still to come: settings (SPB-268) and the team (SPB-269).
import { BACKUP_NOTE, BRANCH, COMMIT, PACKAGE, VERSION, buildSays, deploySays, describeBuild, prepareBuild, prepareDeploy, runBuild, runDeploy } from "./portal-deploy.mjs";
import { BEFORE_EMPTY, BEFORE_RESTORE, COMMENT, SNAPSHOT, WHICH, deleteSays, downloadSays, emptySays, makeSays, prepareDelete, prepareDownload, prepareEmpty, prepareMake, prepareRestore, restoreSays, runDelete, runDownload, runEmpty, runMake, runRestore } from "./portal-backups.mjs";
import { EPIC, FROM, NUMBER, OFFSET, STORY, epicChangeSays, epicDeleteSays, epicSays, prepareEpic, prepareEpicChange, prepareEpicDelete, prepareStatus, prepareStories, prepareStoryChange, prepareTasks, runEpic, runEpicChange, runEpicDelete, runStatus, runStories, runStoryChange, runTasks, statusSays, storiesBody, storiesSay, storyBody, storyChangeSays, tasksBody, tasksSay, unpack } from "./portal-feedback.mjs";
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
  "webhooks": read("Webhooks", "app", "webhooks:/apps/{app}/webhooks"),
  "stories": read("Mendix stories", "app", "epics:/projects/{app}/stories"),
  "feedback": read("App feedback", "app", "feedback:/feedback-items", { query: (v) => ({ projectId: v.app, limit: 50 }) }),
  "settings": read("Constants, scheduled events and runtime settings", "env", "deploy1:/apps/{sub}/environments/{env}/settings"),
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

  // Feedback and Mendix's own board (SPB-270, lib/portal-feedback.mjs). `locked`: the address has no app in it, so its ID comes only
  // from this app's own list. `file`: the answer is a file (portal.file), not data.
  "feedback-list": read("App feedback, a page", "app", "feedback:/feedback-items", { args: { offset: { pattern: OFFSET, required: true } }, query: (v) => ({ projectId: v.app, limit: 100, offset: v.offset }) }),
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
    args: { story: { pattern: STORY, required: true }, title: {}, description: {}, type: {}, points: {}, level: {}, status: {}, file: {}, content: {} }, parts: ["story-set"] },
  "task-create": { title: "Add tasks to a story on the Mendix board", risk: "change", scope: "app", prepare: prepareTasks, says: tasksSay, steps: runTasks,
    args: { story: { pattern: STORY, required: true }, title: {}, done: {}, file: {}, content: {}, feedback: { pattern: FROM } }, parts: ["task-new"] },
  "epic-create": { title: "Add an epic to the Mendix board", risk: "change", scope: "app", prepare: prepareEpic, says: epicSays, steps: runEpic,
    args: { name: {}, objective: {}, labels: {}, file: {}, content: {}, feedback: { pattern: FROM } }, parts: ["epic-new"] },
  "epic-change": { title: "Change an epic on the Mendix board", risk: "change", scope: "app", prepare: prepareEpicChange, says: epicChangeSays, steps: runEpicChange,
    args: { epic: { pattern: EPIC, required: true }, name: {}, objective: {}, file: {}, content: {} }, parts: ["epic-set"] },
  "epic-delete": { title: "Delete an epic from the Mendix board", risk: "change", scope: "app", destroys: true, prepare: prepareEpicDelete, says: epicDeleteSays, steps: runEpicDelete,
    args: { epic: { pattern: EPIC, required: true } }, parts: ["epic-remove"] },
  "feedback-screenshot": part("A feedback screenshot", "app", "GET", "feedback:/feedback-items/{feedback}/screenshot", { args: given("feedback"), locked: true, file: true }),
  "feedback-set-status": part("Change the status", "app", "PATCH", "feedback:/feedback-items/{feedback}", { args: given("feedback", "status"), locked: true, body: (v) => ({ status: v.status }) }),
  "story-new": part("Add the stories", "app", "POST", "epics:/projects/{app}/stories", { args: given("content"), body: storiesBody }),
  "story-set": part("Change the story", "app", "PATCH", "epics:/projects/{app}/stories/{story}", { args: given("story", "content"), body: storyBody }),
  "task-new": part("Add the tasks", "app", "POST", "epics:/projects/{app}/stories/{story}/tasks", { args: given("story", "content"), body: tasksBody }),
  "epic-new": part("Add the epic", "app", "POST", "epics:/projects/{app}/epics", { args: given("content"), body: unpack }),
  "epic-set": part("Change the epic", "app", "PATCH", "epics:/projects/{app}/epics/{epicId}", { args: given("epicId", "content"), body: unpack }),
  "epic-remove": part("Delete the epic", "app", "DELETE", "epics:/projects/{app}/epics/{epicId}", { args: given("epicId") }),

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
