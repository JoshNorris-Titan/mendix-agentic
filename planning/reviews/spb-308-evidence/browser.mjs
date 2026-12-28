// opens a page in a headless Edge of its own, waits until a text shows, returns what the page says and takes its picture
import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process";
const wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
export async function look(url, until, png, profile) {
  const at = path.join(profile, "DevToolsActivePort"), c = spawn("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${path.normalize(profile)}`, "--no-first-run", "--disable-extensions", "--window-size=1200,700", "about:blank"], { stdio: "ignore", windowsHide: true });
  try {
    for (let i = 0; !fs.existsSync(at) || !fs.readFileSync(at, "utf8").includes("\n"); i++) { if (i > 60) throw new Error("the browser didn't start"); await wait(0.5); }
    const port = fs.readFileSync(at, "utf8").split("\n")[0], page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"), ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    let n = 0; const waiting = new Map(); ws.onmessage = (m) => { const r = JSON.parse(m.data); waiting.get(r.id)?.(r); };
    const send = (method, params = {}) => new Promise((ok, no) => { const id = ++n, t = setTimeout(() => no(new Error(`${method}: no answer`)), 20000); waiting.set(id, (r) => { clearTimeout(t); r.error ? no(new Error(r.error.message)) : ok(r.result); }); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value;
    await send("Page.navigate", { url }); let html = "";
    for (let i = 0; i < 60; i++) { await wait(1); html = await js("document.documentElement.outerHTML"); if (html.includes(until)) break; }
    await wait(1); fs.writeFileSync(png, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64")); const text = await js("document.body.innerText"), at2 = await js("location.href"); await send("Browser.close").catch(() => {});
    return { html, text, at: at2 };
  } finally { c.kill(); }
}
