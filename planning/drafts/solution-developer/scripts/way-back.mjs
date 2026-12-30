// Copies a Mendix app's own files somewhere safe before anything is changed. Reads the app's folder, never writes to it.
// node way-back.mjs "<app folder>" [--to "<folder for copies>"]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const stop = (why) => { console.error(`NO COPY MADE: ${why}`); process.exit(1); };
const args = process.argv.slice(2);
const at = args.indexOf("--to");
const root = at >= 0 ? args.splice(at, 2)[1] : path.join(os.homedir(), "solution-developer-copies");
if (args.length !== 1 || !root) stop('give the app\'s folder: node way-back.mjs "<app folder>"');

const app = path.resolve(args[0]);
if (!fs.existsSync(app) || !fs.statSync(app).isDirectory()) stop(`${app} isn't a folder.`);
const models = fs.readdirSync(app).filter((n) => n.toLowerCase().endsWith(".mpr"));
if (models.length !== 1) stop(`${app} has ${models.length} .mpr files; it should have one.`);

const inside = path.relative(app, path.resolve(root));
if (!inside || (!inside.startsWith("..") && !path.isAbsolute(inside))) stop("the copy can't go inside the app's own folder.");

// Made again by Studio Pro, or not part of the app. Only at the top: a module can hold a folder with one of these names.
const SKIP = new Set(["deployment", ".mendix-cache", "theme-cache", "node_modules", "releases", ".git", ".svn"]);
const skip = (dir, name) => dir === app && (SKIP.has(name.toLowerCase()) || name.toLowerCase().endsWith(".mpr.lock"));

const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
const to = path.join(path.resolve(root), path.basename(models[0], path.extname(models[0])), stamp);
if (fs.existsSync(to)) stop(`${to} is already there.`);

let files = 0, bytes = 0;
const links = [];
const copy = (from, dest) => {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip(from, e.name)) continue;
    const a = path.join(from, e.name), b = path.join(dest, e.name);
    if (e.isSymbolicLink()) links.push(path.relative(app, a));
    else if (e.isDirectory()) copy(a, b);
    else if (e.isFile()) {
      fs.copyFileSync(a, b);
      const size = fs.statSync(b).size;
      if (size !== fs.statSync(a).size) throw new Error(`${path.relative(app, a)} changed while it was being copied`);
      files += 1; bytes += size;
    }
  }
};
const whole = path.join(to, "app");
try { copy(app, whole); } catch (e) { stop(`${e.message}. An unfinished copy is in ${to}; don't use it.`); }

// Mendix's built-in database and uploaded files live inside the build output. A running app keeps them locked or changing.
const data = path.join(app, "deployment", "data");
let local = "There was no local data to copy.";
if (fs.existsSync(data)) {
  const dest = path.join(whole, "deployment", "data");
  try { copy(data, dest); local = "It includes the app's local data (built-in database and uploaded files)."; }
  catch (e) {
    fs.rmSync(dest, { recursive: true, force: true });
    local = `LOCAL DATA NOT COPIED: ${e.message}. Stop the app and run this again if what's stored in it matters.`;
  }
}

const git = fs.existsSync(path.join(app, ".git"));
const steps = [
  "HOW TO GO BACK",
  "",
  `This is ${models[0]} as it was last saved before ${new Date().toLocaleString()}.`,
  local,
  "A database outside the app's folder isn't in this copy.",
  "",
  "Going back also undoes everything done in the app since then, other people's work included. These steps keep it, so nothing is lost.",
  "",
  "1. Stop the app and close Studio Pro.",
  `2. Rename the folder ${app} by adding " (before going back)" to its name.`,
  `3. Copy the "app" folder next to this file to where the old one was, and name it ${path.basename(app)}.`,
  ...(git ? ["4. Move the hidden .git folder from the renamed folder into the new one. It holds the version history."] : []),
  `${git ? 5 : 4}. Open ${models[0]} in the new folder.`,
  "",
];
fs.writeFileSync(path.join(to, "HOW TO GO BACK.txt"), steps.join("\r\n"));

console.log(`COPY: ${to}`);
console.log(`${files} files, ${(bytes / 1048576).toFixed(1)} MB. ${local}`);
console.log("Left out: build output, caches and version history. It holds what was last saved in Studio Pro.");
if (links.length) console.log(`Not copied, because they're links to somewhere else: ${links.join(", ")}`);
console.log(`HOW TO GO BACK.txt in that folder says how to put it back.`);
