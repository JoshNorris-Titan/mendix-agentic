// The one way the suite's scripts change a Studio Pro version's row of %LOCALAPPDATA%\Mendix\Settings.sqlite (set-mcp-port.mjs,
// set-run-config.mjs, SPB-333). An open Studio Pro or a launch's port guard can be writing that file: then this waits, WAIT_S at
// most, and says so when it stays busy. The backup, the read and the write are made while no other program can write, so
// nothing written meanwhile is undone, and the backup isn't half of somebody's write.
// It waits gently: every try to open the file for writing holds a read lock for a moment, and a program that saves right then
// without waiting itself gets "database is locked". SQLite's own wait tries up to 10 times a second and made some saves
// fail so (4 of 160 tried, SPB-333), so this one tries every TRY_MS, and while the other's journal shows it is in the middle of a save only every SAVING_MS
// (a journal can be a crash's leftover too, which goes when the file is opened).
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const WAIT_S = 10;
const TRY_MS = 500, SAVING_MS = 3000;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const isBusy = (e) => [5, 6].includes(e.errcode & 0xff);   // SQLite's busy and locked
// can't open, only to read, or not to copy: a program that has the file to itself, or a file nobody may write
const isShut = (e) => [8, 14].includes(e.errcode & 0xff) || /^(EBUSY|EPERM|EACCES)$/.test(e.code);

// change(settings) -> the row's new text, or the same text to write nothing; what it throws leaves everything as it was.
// -> { backup, settings: the text as it is afterwards }
export function changeSettings(version, change) {
  const dir = path.join(process.env.LOCALAPPDATA, "Mendix"), file = path.join(dir, "Settings.sqlite");
  if (!fs.existsSync(file)) throw new Error(`no ${file}: Studio Pro makes it the first time it is opened`);
  const until = Date.now() + WAIT_S * 1000;
  for (let tried = Date.now(); ; tried = Date.now()) {
    while (fs.existsSync(`${file}-journal`) && Date.now() < Math.min(tried + SAVING_MS, until)) sleep(50);
    let db = null, open = false, backup = null;
    try {
      db = new DatabaseSync(file, { timeout: 0 });
      db.exec("BEGIN IMMEDIATE"); open = true;
      db.exec("PRAGMA busy_timeout = 2000");   // for this one's own COMMIT, when somebody is reading
      const backups = path.join(dir, "settings-backups"); fs.mkdirSync(backups, { recursive: true });
      backup = path.join(backups, `Settings.sqlite.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`);
      // by SQLite, through a connection of its own: a plain copy lacks what a file in WAL mode still has beside it
      const reader = new DatabaseSync(file, { readOnly: true, timeout: 2000 });
      try { reader.prepare("VACUUM INTO ?").run(backup); } finally { reader.close(); }
      const read = () => db.prepare("select Settings from ModelerSettings where Version = ?").get(version)?.Settings, was = read();
      if (was === undefined) throw new Error(`no settings row for Studio Pro ${version}`);
      const now = change(was);
      if (now !== was) {
        const n = db.prepare("update ModelerSettings set Settings = ? where Version = ?").run(now, version).changes;
        if (n !== 1) throw new Error(`the update touched ${n} rows; nothing written`);
      }
      const settings = read(); db.exec("COMMIT"); open = false;
      return { backup, settings };
    } catch (e) {
      if (!isBusy(e) && !isShut(e)) throw e;
      if (backup) fs.rmSync(backup, { force: true });   // of a try that wrote nothing
      if (Date.now() >= until) throw new Error(isBusy(e)
        ? `${file} stayed busy for ${WAIT_S} s: another program is using it (a Studio Pro saving its settings, or another launch), so nothing was changed. Let it finish, or close that Studio Pro, then run this again (${e.message})`
        : `${file} couldn't be written for ${WAIT_S} s: another program has it to itself, or it is read-only. Nothing was changed (${e.message})`);
    } finally {
      if (open) try { db.exec("ROLLBACK"); } catch { /* closing undoes it too */ }
      try { db?.close(); } catch { /* the process ends */ }
    }
    sleep(Math.max(0, Math.min(TRY_MS, until - Date.now())));
  }
}
