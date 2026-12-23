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
//             `env` in them is the environment a yes is worked out for
//   steps     (t, values, env, facts) => { ok, line }; parts: the ids of the "part" entries it may send
// A "part" is one request of such a change. It can't be read, planned or run by itself.
//
// Still to come: backups (SPB-267), settings (SPB-268) and the team (SPB-269).
import { BACKUP_NOTE, BRANCH, COMMIT, PACKAGE, VERSION, buildSays, deploySays, describeBuild, prepareBuild, prepareDeploy, runBuild, runDeploy } from "./portal-deploy.mjs";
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
  "backups": read("Backup list", "env", "deploy2:/apps/{app}/environments/{envId}/snapshots", { query: () => ({ limit: 50 }) }),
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

  "branch": part("Branch", "app", "GET", "repository:/repositories/{app}/branches/{branch}", { args: given("branch") }),
  "commits": part("Commits", "app", "GET", "repository:/repositories/{app}/branches/{branch}/commits", { args: { ...given("branch"), cursor: {} }, query: (v) => ({ limit: 100, cursor: v.cursor }) }),
  "package": part("Package", "app", "GET", "deploy1:/apps/{sub}/packages/{package}", { args: given("package") }),
  "build-start": part("Start the build", "app", "POST", "deploy1:/apps/{sub}/packages", { args: given("branch", "commit", "version"),
    body: (v) => ({ Branch: v.branch === "main" ? "main" : `branches/${v.branch}`, Revision: v.commit, Version: v.version, Description: describeBuild(v) }) }),
  "backup-start": part("Start the backup", "env", "POST", SNAPSHOTS, { body: () => ({ comment: BACKUP_NOTE }) }),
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
