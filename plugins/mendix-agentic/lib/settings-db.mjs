// The one way the suite's scripts change a Studio Pro version's row of %LOCALAPPDATA%\Mendix\Settings.sqlite (set-mcp-port.mjs,
// set-run-config.mjs, SPB-333). An open Studio Pro or a launch's port guard can be writing that file: then this waits, WAIT_S at
// most, and says so when it stays busy. The backup, the read and the write are made while no other program can write, so
// nothing written meanwhile is undone, and the backup isn't half of somebody's write.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const WAIT_S = 10;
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
  for (;;) {
    let db = null, open = false;
    try {
      db = new DatabaseSync(file, { timeout: Math.max(1, until - Date.now()) });
      db.exec("BEGIN IMMEDIATE"); open = true;
      const backups = path.join(dir, "settings-backups"); fs.mkdirSync(backups, { recursive: true });
      const backup = path.join(backups, `Settings.sqlite.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`);
      fs.copyFileSync(file, backup);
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
      if (Date.now() >= until) throw new Error(isBusy(e)
        ? `${file} stayed busy for ${WAIT_S} s: another program is using it (a Studio Pro saving its settings, or another launch), so nothing was changed. Let it finish, or close that Studio Pro, then run this again (${e.message})`
        : `${file} couldn't be written for ${WAIT_S} s: another program has it to itself, or it is read-only. Nothing was changed (${e.message})`);
    } finally {
      if (open) try { db.exec("ROLLBACK"); } catch { /* closing undoes it too */ }
      try { db?.close(); } catch { /* the process ends */ }
    }
    sleep(100);
  }
}
