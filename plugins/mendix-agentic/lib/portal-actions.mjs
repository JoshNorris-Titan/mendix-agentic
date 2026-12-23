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
// No change is on the list yet: deploying (SPB-266), backups (SPB-267), settings (SPB-268) and the team (SPB-269) add theirs.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const yesterday = () => new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const read = (title, scope, url, more = {}) => ({ title, risk: "read", scope, method: "GET", url, ...more });

export const ACTIONS = {
  "project": read("Project details and roles", "app", "projects:/projects/{app}"),
  "team": read("Team members", "app", "projects:/projects/{app}/members"),
  "cloud-app": read("The app's hosting", "app", "cloud4:/apps/{app}"),
  "environments": read("Environments and what each runs", "app", "cloud4:/apps/{app}/environments"),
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
