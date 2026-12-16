// A stand-in for a Mendix app, for screen-demo's tests (SPB-156, SPB-176). Like Mendix it has: a strict sign-in
// (POST /xas/ "login", a session cookie, only known accounts and the password "fixture"), sign-out through
// window.mx.logout() (POST /xas/ "logout"), pages that change without a reload (/p/home, /p/reports), a Data grid 2
// whose rows, header filter and sort come from the server, a Combo box that loads its options and a multi-select
// one that stays open, a progress bar that appears a moment after a server call starts, a popup with an underlay,
// message boxes and Mendix's error box, editable inputs, a text area, placeholders, tooltips and alt text holding
// names, and saves and deletes the client sends as /xas/ commit, delete and executeaction requests.
//   const app = await startFixture(); ... app.url ... app.log ... await app.close();
// app.log lists every /xas/ request the app received: { action, user, name, path, at }. The account "broken"
// (or broken.N@example.invalid) signs in, and then the app fails its first data call (an app error after sign-in).
import http from "node:http";
import { randomBytes } from "node:crypto";

export const PASSWORD = "fixture";
const ACCOUNTS = /^([a-z]+\.\d+@example\.invalid|viewer|editor|broken)$/i;

const shell = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>">
<style>body{font:14px Segoe UI,sans-serif;margin:0}header{display:flex;gap:16px;padding:12px 20px;background:#eef}
body.login{background:#1b2b44;color:#fff}
.mx-underlay{position:fixed;inset:0;background:rgba(0,0,0,.3)}.modal-dialog{position:fixed;left:30%;top:25%;width:40%;background:#fff;border:1px solid #888;padding:0}
.modal-header{padding:10px;background:#ddd}.modal-body{padding:16px}.modal-footer{padding:10px;display:flex;gap:8px;justify-content:flex-end}
.mx-progress{position:fixed;top:0;left:0;right:0;height:4px;background:#36c}.footer-bar{position:fixed;bottom:0;left:0;right:0;padding:16px;background:#f4f4f4;display:flex;justify-content:flex-end}
.chat-bubble{position:fixed;right:20px;bottom:90px;width:60px;height:60px;border-radius:30px;background:#c33}
.widget-combobox-menu{border:1px solid #999;background:#fff}[role=row]{display:flex;gap:24px;padding:6px;border-bottom:1px solid #ddd}
[role=columnheader]{font-weight:600}</style></head><body${title === "Sign in" ? ' class="login"' : ""}>${body}</body></html>`;

// Mendix's login.html: the same ids, and a POST to /xas/ that answers 401 for a wrong name or password.
const LOGIN = shell("Sign in", `<form onsubmit="return false" style="padding:40px">
<input id="usernameInput"><input id="passwordInput" type="password"><button id="loginButton">Sign in</button><div id="loginMessage"></div></form>
<script>
loginButton.onclick = async () => {
  loginMessage.textContent = "";
  const r = await fetch("/xas/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "login", params: { username: usernameInput.value, password: passwordInput.value } }) });
  if (r.ok) location = "/index.html"; else loginMessage.textContent = "The username or password you entered is incorrect.";
};
</script>`);

const HOME = `
<h2>Timesheets</h2>
<div class="mx-name-banner" style="background:#ffd;padding:8px">Titan Time was updated</div>
<div class="mx-name-dgWeeks widget-datagrid"><div role="grid">
  <div role="row" class="header"><div role="columnheader" title="Week"><div class="column-header" id="sortWeek">Week</div>
  <div class="mx-name-filterWeek"><input placeholder="Search weeks"></div></div><div role="columnheader" title="Owner"><div class="column-header">Owner</div></div></div>
  <div id="rows"></div></div></div>
<button class="mx-name-btnNew">New</button> <button class="mx-name-btnSlow">Refresh</button> <button class="mx-name-btnError">Break</button> <button class="mx-name-btnFail">Fail</button>
<button class="mx-name-btnNext">Next</button> <button class="mx-name-btnTidy">Tidy</button> <button class="mx-name-btnAfter">Look again</button> <button class="mx-name-btnOpenReport">Open report</button> <button class="mx-name-btnTimer">Remind me</button>
<button class="mx-name-btnHang">Watch</button> <button class="mx-name-btnLate">Later</button> <button class="mx-name-btnDetails">Details</button>
<button class="mx-name-btnTwin" style="display:none">Hidden twin</button><button class="mx-name-btnTwin">Visible twin</button>
<div class="mx-name-cbProject" style="margin-top:12px;width:300px"><div class="widget-combobox-input-container" style="border:1px solid #999;padding:6px">Pick a project</div>
<div id="menu" class="widget-combobox-menu" style="display:none;position:fixed"><div class="widget-combobox-item">Alpha Project</div><div class="widget-combobox-item">Alpha</div><div class="widget-combobox-item">Beta</div></div></div>
<div class="mx-name-cbPeople" style="margin-top:12px;width:300px"><div class="widget-combobox-input-container" style="border:1px solid #999;padding:6px"><input class="widget-combobox-input" placeholder="Pick people" readonly style="border:0;width:100%"></div>
<div id="people" class="widget-combobox-menu" style="display:none"></div></div>
<div class="mx-name-rbKind" style="margin-top:12px"><label><input type="radio" name="kind" value="billable">Billable</label><label><input type="radio" name="kind" value="internal">Internal</label></div>
<div id="picked"></div><div id="state"></div><div id="peoplePicked"></div>
<div class="mx-name-txtNote" style="margin-top:12px"><input id="note"></div>
<div class="mx-name-txtRemark" style="margin-top:12px"><input id="remark"></div>
<div class="mx-name-txtOwner"><input id="owner" value="Renamed Consultant Two"></div>
<div class="mx-name-txtDelegate"><input id="delegate" placeholder="e.g. Renamed Consultant Two"></div>
<div class="mx-name-txtComments"><textarea id="comments">Checked by Renamed Consultant Two</textarea></div>
<span class="mx-name-avatar" title="Renamed Consultant Two" aria-label="Renamed Consultant Two">RC</span>
<img class="mx-name-imgOwner" alt="Renamed Consultant Two" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'/>">
<div style="height:2400px"></div><button class="mx-name-btnFar">Far down</button><div style="height:1400px"></div>`;

const REPORTS = `<h2>Reports</h2><div class="mx-name-txtReport">Hours by week for Renamed Consultant Two</div><button class="mx-name-btnBack">Back</button>`;

const INDEX = shell("Fixture App", `<header><button class="mx-name-navHome">Home</button><button class="mx-name-btnReports">Reports</button><span class="mx-name-userName">manual_consultant</span></header>
<main id="main" style="padding:20px"></main>
<div class="footer-bar"><button class="mx-name-btnSubmit">Submit week</button></div>
<div class="chat-bubble"></div>
<script>
const PAGES = { home: { title: "Fixture App - Renamed Consultant Two", html: ${JSON.stringify(HOME)} }, reports: { title: "Reports - Fixture App", html: ${JSON.stringify(REPORTS)} } };
// Mendix's client: every server call is a POST to /xas/ with a JSON body; the progress bar shows after a moment
async function xas(body) {
  const t = setTimeout(() => { const p = document.createElement("div"); p.className = "mx-progress"; document.body.appendChild(p); }, 100);
  try {
    const r = await fetch("/xas/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.status === 401) { location = "/login.html"; return null; }
    if (!r.ok) { showError(); return null; }
    return await r.json();
  } catch { return null; } finally { clearTimeout(t); document.querySelector(".mx-progress")?.remove(); }
}
async function call(path) {
  const t = setTimeout(() => { const p = document.createElement("div"); p.className = "mx-progress"; document.body.appendChild(p); }, 100);
  try { return await fetch(path); } finally { clearTimeout(t); document.querySelector(".mx-progress")?.remove(); }
}
function showError() { document.body.insertAdjacentHTML("beforeend", '<div class="modal-dialog mx-dialog-error"><div class="modal-body">An error occurred, please contact your system administrator.</div><div class="modal-footer"><button>OK</button></div></div>'); document.querySelector(".mx-dialog-error button").onclick = () => document.querySelector(".mx-dialog-error").remove(); }
window.mx = { logout: async () => { await fetch("/xas/", { method: "POST", headers: { "content-type": "application/json" }, body: '{"action":"logout"}' }).catch(() => {}); location = "/login.html"; } };
let sort = "asc", filter = "";
async function loadRows() {
  const r = await xas({ action: "retrieve_by_xpath", params: { entity: "Fixture.Week", filter, sort } });
  const rows = document.getElementById("rows");
  if (r && rows) rows.innerHTML = r.rows.map((w) => '<div role="row"><div role="gridcell">' + w.week + '</div><div role="gridcell">' + w.owner + '</div></div>').join("");
}
// pages change without a reload, as Mendix's do
function show(page, push) {
  const p = PAGES[page] || PAGES.home;
  document.title = p.title;
  main.innerHTML = p.html;
  if (push) history.pushState({}, "", "/p/" + page);
  if (page === "reports") { document.querySelector(".mx-name-btnBack").onclick = () => show("home", true); return; }
  wireHome(); loadRows();
}
addEventListener("popstate", () => show(location.pathname.replace(/^\\/p\\//, "") || "home", false));
document.querySelector(".mx-name-btnReports").onclick = () => show("reports", true);
document.querySelector(".mx-name-navHome").onclick = () => show("home", true);
function wireHome() {
  const $ = (s) => document.querySelector(s);
  $("#sortWeek").onclick = () => { sort = sort === "asc" ? "desc" : "asc"; loadRows(); };
  let deb; $(".mx-name-filterWeek input").oninput = (e) => { clearTimeout(deb); deb = setTimeout(() => { filter = e.target.value; loadRows(); }, 300); };
  $(".mx-name-btnSlow").onclick = async () => { state.textContent = "loading"; await call("/xas/slow"); state.textContent = "refreshed"; };
  $(".mx-name-btnFail").onclick = () => call("/xas/fail");
  $(".mx-name-btnError").onclick = showError;
  // buttons whose captions don't read as a change, but which save or delete
  $(".mx-name-btnNext").onclick = async () => { if (await xas({ action: "commit", params: { entity: "Fixture.Week" } })) state.textContent = "committed"; };
  $(".mx-name-btnTidy").onclick = async () => { if (await xas({ action: "delete", params: { entity: "Fixture.Week" } })) state.textContent = "deleted"; };
  // a call that never answers and shows no progress bar (a long poll), and one that fails a moment after its click
  $(".mx-name-btnHang").onclick = () => { fetch("/xas/", { method: "POST", headers: { "content-type": "application/json" }, body: '{"action":"executeaction","params":{"actionname":"Fixture.ACT_Poll"},"hang":true}' }).catch(() => {}); };
  $(".mx-name-btnLate").onclick = () => setTimeout(() => fetch("/xas/fail").catch(() => {}), 1500);
  // a page shown without a new address or title (Mendix's content-only page change)
  $(".mx-name-btnDetails").onclick = () => { main.innerHTML = '<h2>Week details</h2><div class="mx-name-txtDetails">Week 13</div>'; };
  $(".mx-name-btnFar").onclick = () => { state.textContent = "far"; };
  $(".mx-name-btnAfter").onclick = () => xas({ action: "executeaction", params: { actionname: "Fixture.ACT_LookAgain" } });
  // Mendix 10/11: a microflow call by operation id only (no name), started by a click, and one a timer starts later
  $(".mx-name-btnOpenReport").onclick = () => xas({ action: "runtimeOperation", operationId: "opOpenReport", params: {}, validationGuids: [], changes: {}, objects: [] });
  // Mendix 10/11: a text box whose on-change microflow saves, called by operation id only
  $("#remark").onchange = () => xas({ action: "runtimeOperation", operationId: "opRemarkSave", params: {}, validationGuids: [], changes: {}, objects: [] });
  $(".mx-name-btnTimer").onclick = () => setTimeout(() => xas({ action: "runtimeOperation", operationId: "opTimerTick", params: {}, validationGuids: [], changes: {}, objects: [] }), 9000);
  // an on-change action that saves
  $("#note").onchange = async (e) => { if (await xas({ action: "executeaction", params: { actionname: "Fixture.OCH_Note_Save" } })) state.textContent = "committed:" + e.target.value; };
  // like Mendix's combo box: the menu is placed with position fixed from the input's on-screen rectangle; a pick commits
  $(".mx-name-cbProject .widget-combobox-input-container").onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); Object.assign(menu.style, { display: "block", left: r.left + "px", top: r.bottom + "px", width: r.width + "px" }); };
  for (const o of document.querySelectorAll("#menu .widget-combobox-item")) o.onclick = async () => { menu.style.display = "none"; picked.textContent = "picked:" + o.textContent; await xas({ action: "commit", params: { entity: "Fixture.Project" } }); };
  // a multi-select that loads its options from the server and stays open until it loses focus
  const pin = $(".mx-name-cbPeople input"), list = $("#people");
  $(".mx-name-cbPeople .widget-combobox-input-container").onclick = async () => {
    pin.focus(); list.style.display = "block"; list.innerHTML = '<div class="widget-combobox-menu-header">Loading...</div>';
    const r = await xas({ action: "retrieve_by_xpath", params: { entity: "Fixture.Person" } });
    list.innerHTML = '<div class="widget-combobox-menu-header">People</div>' + (r ? r.people : []).map((n) => '<div class="widget-combobox-item"><input type="checkbox" tabindex="-1"> ' + n + '</div>').join("");
    for (const o of list.querySelectorAll(".widget-combobox-item")) {
      o.onmousedown = (e) => e.preventDefault();
      o.onclick = () => { const c = o.querySelector("input"); c.checked = !c.checked; peoplePicked.textContent = [...list.querySelectorAll(".widget-combobox-item")].filter((x) => x.querySelector("input").checked).map((x) => x.textContent.trim()).join(","); };
    }
  };
  pin.onblur = () => { list.style.display = "none"; };
  for (const r of document.querySelectorAll(".mx-name-rbKind input")) r.onchange = () => xas({ action: "executeaction", params: { actionname: "Fixture.OCH_Kind_Save" } });
  $(".mx-name-btnNew").onclick = () => {
    document.body.insertAdjacentHTML("beforeend", '<div class="mx-underlay"></div><div class="modal-dialog"><div class="modal-header">New week</div><div class="modal-body"><div class="mx-name-txtName"><input></div></div><div class="modal-footer"><button class="mx-name-btnCancel">Cancel</button><button class="mx-name-btnSave">Save</button></div></div>');
    const close = () => { document.querySelector(".modal-dialog").remove(); document.querySelector(".mx-underlay").remove(); };
    document.querySelector(".mx-name-btnSave").onclick = async () => {
      await xas({ action: "commit", params: { entity: "Fixture.Week" }, delay: 900 }); close();
      document.body.insertAdjacentHTML("beforeend", '<div class="modal-dialog mx-dialog-info"><div class="modal-body">Saved</div><div class="modal-footer"><button>OK</button></div></div>');
      document.querySelector(".mx-dialog-info button").onclick = () => document.querySelector(".mx-dialog-info").remove();
    };
    document.querySelector(".mx-name-btnCancel").onclick = close;
  };
}
show(location.pathname.startsWith("/p/") ? location.pathname.slice(3) : "home", false);
</script>`);

const WEEKS = [
  { week: "Week 12", owner: "Renamed Consultant Two" },
  { week: "Week 13", owner: "Jordan Example" },
  { week: "Week 14", owner: "E2E TT729 1788" },
];
const PEOPLE = ["Ada Lane", "Ben Ortiz", "Cleo Park"];

export async function startFixture() {
  const log = [];
  const sessions = new Map();   // id -> { user, failNext }
  const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => { b += c; }); req.on("end", () => r(b)); });
  const sessionOf = (req) => sessions.get(/(?:^|;\s*)XASSESSIONID=([^;]+)/.exec(req.headers.cookie || "")?.[1]);
  const json = (res, code, obj, headers = {}) => { res.writeHead(code, { "content-type": "application/json", ...headers }); res.end(JSON.stringify(obj)); };

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    const s = sessionOf(req);
    if (u.pathname === "/xas/slow") { log.push({ path: u.pathname, user: s?.user ?? "", at: Date.now() }); return setTimeout(() => json(res, 200, {}), 900); }
    if (u.pathname === "/xas/fail") { log.push({ path: u.pathname, user: s?.user ?? "", at: Date.now() }); res.writeHead(500); return res.end("boom"); }
    if (u.pathname === "/xas/" && req.method === "POST") {
      let body = {};
      try { body = JSON.parse(await readBody(req)); } catch {}
      const entry = { path: u.pathname, action: body.action, name: body.params?.actionname || body.operationId || "", user: s?.user ?? "", at: Date.now() };
      log.push(entry);
      if (body.action === "login") {
        const { username = "", password = "" } = body.params || {};
        if (!ACCOUNTS.test(username) || password !== PASSWORD) { entry.result = "refused"; return json(res, 401, { error: "refused" }); }
        const id = randomBytes(12).toString("hex");
        sessions.set(id, { user: username, failNext: /^broken\b/i.test(username) });
        entry.user = username;
        return json(res, 200, {}, { "set-cookie": `XASSESSIONID=${id}; Path=/; HttpOnly` });
      }
      if (body.action === "logout") {
        for (const [id, v] of sessions) if (v === s) sessions.delete(id);
        return json(res, 200, {}, { "set-cookie": "XASSESSIONID=; Path=/; Max-Age=0" });
      }
      if (!s) return json(res, 401, { error: "no session" });
      if (body.hang) return;   // never answers
      if (s.failNext) { s.failNext = false; res.writeHead(500); return res.end("boom"); }
      const answer = () => {
        if (body.action === "retrieve_by_xpath" && body.params?.entity === "Fixture.Person") return json(res, 200, { people: PEOPLE });
        if (body.action === "retrieve_by_xpath") {
          const f = String(body.params?.filter || "").toLowerCase();
          const rows = WEEKS.filter((w) => !f || `${w.week} ${w.owner}`.toLowerCase().includes(f));
          if (body.params?.sort === "desc") rows.reverse();
          return json(res, 200, { rows });
        }
        return json(res, 200, {});
      };
      // data calls take a moment, as a real server's do (the progress bar shows); a save can ask for longer
      return setTimeout(answer, Number(body.delay) || (body.action === "retrieve_by_xpath" ? 350 : 250));
    }
    const signedIn = !!s;
    if (u.pathname === "/login.html") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(LOGIN); }
    if (u.pathname === "/" || u.pathname === "/index.html" || u.pathname.startsWith("/p/")) {
      // Mendix sends a visitor with no session to its sign-in page
      if (!signedIn) { res.writeHead(302, { location: "/login.html" }); return res.end(); }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(INDEX);
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url, log, sessions,
    /** The /xas/ requests with this action (and user, when given). */
    calls: (action, user) => log.filter((e) => e.action === action && (user === undefined || e.user.toLowerCase() === String(user).toLowerCase())),
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}
