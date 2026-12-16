// A stand-in for a Mendix app, for screen-demo's tests (SPB-156): the same sign-in page, mx-name-* widgets, a
// progress bar that appears a moment after a server call starts (/xas/), a popup with an underlay behind it, a
// Combo box, a grid, a message box, Mendix's error box, a failing server call, and test-looking data.
//   const app = await startFixture(); ... app.url ... await app.close();
import http from "node:http";

const shell = (body) => `<!doctype html><html><head><meta charset="utf-8"><title>Fixture App</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>">
<style>body{font:14px Segoe UI,sans-serif;margin:0}header{display:flex;gap:16px;padding:12px 20px;background:#eef}
.mx-underlay{position:fixed;inset:0;background:rgba(0,0,0,.3)}.modal-dialog{position:fixed;left:30%;top:25%;width:40%;background:#fff;border:1px solid #888;padding:0}
.modal-header{padding:10px;background:#ddd}.modal-body{padding:16px}.modal-footer{padding:10px;display:flex;gap:8px;justify-content:flex-end}
.mx-progress{position:fixed;top:0;left:0;right:0;height:4px;background:#36c}.footer-bar{position:fixed;bottom:0;left:0;right:0;padding:16px;background:#f4f4f4;display:flex;justify-content:flex-end}
.chat-bubble{position:fixed;right:20px;bottom:90px;width:60px;height:60px;border-radius:30px;background:#c33}
.widget-combobox-menu{border:1px solid #999;background:#fff}[role=row]{padding:6px;border-bottom:1px solid #ddd}</style></head><body>${body}</body></html>`;

const LOGIN = shell(`<form onsubmit="return false" style="padding:40px">
<input id="usernameInput"><input id="passwordInput" type="password"><button id="loginButton" onclick="if(passwordInput.value)location='/index.html';else loginMessage.textContent='Sign in failed.'">Sign in</button><div id="loginMessage"></div></form>`);

const INDEX = shell(`<header><span class="mx-name-navHome">Home</span><button class="mx-name-btnReports">Reports</button><span class="mx-name-userName">manual_consultant</span></header>
<main style="padding:20px">
<h2>Timesheets</h2>
<div class="mx-name-banner" style="background:#ffd;padding:8px">Titan Time was updated</div>
<div class="mx-name-dgWeeks">${["Week 12 - Renamed Consultant Two", "Week 13 - Jordan Example", "Week 14 - E2E TT729 1788"].map((t) => `<div role="row">${t}</div>`).join("")}</div>
<button class="mx-name-btnNew">New</button> <button class="mx-name-btnSlow">Refresh</button> <button class="mx-name-btnError">Break</button> <button class="mx-name-btnFail">Fail</button>
<button class="mx-name-btnTwin" style="display:none">Hidden twin</button><button class="mx-name-btnTwin">Visible twin</button>
<div class="mx-name-cbProject" style="margin-top:12px;width:300px"><div class="widget-combobox-input-container" onclick="openMenu(this)" style="border:1px solid #999;padding:6px">Pick a project</div>
<div id="menu" class="widget-combobox-menu" style="display:none;position:fixed"><div class="widget-combobox-item" onclick="pickProj(this)">Alpha Project</div><div class="widget-combobox-item" onclick="pickProj(this)">Alpha</div><div class="widget-combobox-item" onclick="pickProj(this)">Beta</div></div></div>
<div id="picked"></div><div id="state"></div>
<div class="mx-name-txtNote" style="margin-top:12px"><input id="note" onchange="state.textContent='committed:'+this.value"></div>
</main>
<div class="footer-bar"><button class="mx-name-btnSubmit">Submit week</button></div>
<div class="chat-bubble"></div>
<script>
window.mx = { logout() { location = "/login.html"; } };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") {} });
// like Mendix's combo box: the menu is placed with position fixed from the input's on-screen rectangle
function openMenu(box) { const r = box.getBoundingClientRect(); Object.assign(menu.style, { display: "block", left: r.left + "px", top: r.bottom + "px", width: r.width + "px" }); }
function pickProj(el) { picked.textContent = "picked:" + el.textContent; menu.style.display = "none"; }
async function call(path) {
  const t = setTimeout(() => { const p = document.createElement("div"); p.className = "mx-progress"; document.body.appendChild(p); }, 100);
  try { const r = await fetch(path); return r; } finally { clearTimeout(t); document.querySelector(".mx-progress")?.remove(); }
}
document.querySelector(".mx-name-btnSlow").onclick = async () => { state.textContent = "loading"; await call("/xas/slow"); state.textContent = "refreshed"; };
document.querySelector(".mx-name-btnFail").onclick = () => call("/xas/fail");
document.querySelector(".mx-name-btnNew").onclick = () => {
  document.body.insertAdjacentHTML("beforeend", '<div class="mx-underlay"></div><div class="modal-dialog"><div class="modal-header">New week</div><div class="modal-body"><div class="mx-name-txtName"><input></div></div><div class="modal-footer"><button class="mx-name-btnCancel">Cancel</button><button class="mx-name-btnSave">Save</button></div></div>');
  const close = () => { document.querySelector(".modal-dialog").remove(); document.querySelector(".mx-underlay").remove(); };
  document.querySelector(".mx-name-btnSave").onclick = async () => { await call("/xas/slow"); close(); document.body.insertAdjacentHTML("beforeend", '<div class="modal-dialog mx-dialog-info"><div class="modal-body">Saved</div><div class="modal-footer"><button>OK</button></div></div>'); document.querySelector(".mx-dialog-info button").onclick = () => document.querySelector(".mx-dialog-info").remove(); };
  document.querySelector(".mx-name-btnCancel").onclick = close;
};
document.querySelector(".mx-name-btnError").onclick = () => document.body.insertAdjacentHTML("beforeend", '<div class="modal-dialog mx-dialog-error"><div class="modal-body">An error occurred, please contact your system administrator.</div><div class="modal-footer"><button>OK</button></div></div>');
</script>`);

export async function startFixture() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/xas/slow") return setTimeout(() => { res.writeHead(200, { "content-type": "application/json" }); res.end("{}"); }, 900);
    if (u.pathname === "/xas/fail") { res.writeHead(500); return res.end("boom"); }
    const page = u.pathname === "/login.html" ? LOGIN : u.pathname === "/" || u.pathname === "/index.html" ? INDEX : null;
    if (!page) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(page);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}
