// Regenerates planning/research-notes.html from planning/research-notes.md:
// the page's <pre id="src"> holds the notes' text, HTML-escaped.
// Usage (from the repo root): node planning/tools/build-research-notes.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const md = fs.readFileSync(path.join(dir, "research-notes.md"), "utf8");
const htmlFile = path.join(dir, "research-notes.html");
const html = fs.readFileSync(htmlFile, "utf8");
if (!/<pre id="src">[\s\S]*?<\/pre>/.test(html)) throw new Error('no <pre id="src"> in research-notes.html');
const esc = md.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
fs.writeFileSync(htmlFile, html.replace(/(<pre id="src">)[\s\S]*?(<\/pre>)/, (_, a, b) => a + esc + b));
console.log("research-notes.html regenerated:", md.split("\n").length, "lines");
