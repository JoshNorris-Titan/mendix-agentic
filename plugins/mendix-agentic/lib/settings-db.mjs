// The one way the suite's scripts change a Studio Pro version's row of %LOCALAPPDATA%\Mendix\Settings.sqlite (set-mcp-port.mjs,
// set-run-config.mjs, SPB-333). An open Studio Pro or a launch's port guard can be writing that file: then this waits, WAIT_S at
// most, and says so when it stays busy.
// The backup is made first, without keeping anybody from writing, and the change after it in one short write; when somebody wrote in
// between, both are made again. So nothing written meanwhile is undone, and the backup is the file as it was right before.
// It waits gently, since a program that saves without waiting itself gets "database is locked" when it meets this one: a try
// every TRY_MS, and while the other's journal shows it is in the middle of a save, only every SAVING_MS (a journal can be a crash's
// leftover too, which goes when the file is opened). That spares a save already under way; one that begins just as this writes
// can still be refused, about as often as with a plain update.
// A program that goes on reading holds this one's write up, and while it waits, 2 s a try, others can't begin to read.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const WAIT_S = 10;
const TRY_MS = 500, SAVING_MS = 3000;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const isBusy = (e) => [5, 6].includes(e.errcode & 0xff);   // SQLite's busy and locked
// can't open, or only to read: a program that has the file to itself, or a file nobody may write
const isShut = (e) => [8, 14].includes(e.errcode & 0xff) || /^(EBUSY|EPERM|EACCES)$/.test(e.code);

// A plain copy takes no lock, so it is in nobody's way; the caller sees whether somebody wrote while it was made. In WAL mode the
// last changes are in a file beside it, so there SQLite makes the copy, which keeps nobody from writing in that mode. -> where
function backUp(file, folder) {
  const to = path.join(folder, `Settings.sqlite.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`), bytes = fs.readFileSync(file);
  try {
    fs.mkdirSync(folder, { recursive: true });
    if (bytes[18] !== 2) fs.writeFileSync(to, bytes);   // that byte of a database's head: 2 in WAL mode
    else { const db = new DatabaseSync(file, { readOnly: true, timeout: 0 }); try { db.prepare("VACUUM INTO ?").run(to); } finally { db.close(); } }
  } catch (e) {
    fs.rmSync(to, { force: true }); if (isBusy(e)) throw e;
    throw new Error(`the backup couldn't be written in ${folder}, so nothing was changed: ${e.message}`);
  }
  return to;
}

// change(settings) -> the row's new text, or the same text to write nothing; what it throws leaves everything as it was. It can be asked more than once.
// -> { backup, settings: the text as it is afterwards }
export function changeSettings(version, change) {
  const dir = path.join(process.env.LOCALAPPDATA, "Mendix"), file = path.join(dir, "Settings.sqlite");
  if (!fs.existsSync(file)) throw new Error(`no ${file}: Studio Pro makes it the first time it is opened`);
  const until = Date.now() + WAIT_S * 1000;
  for (let tried = Date.now(); ; tried = Date.now()) {
    while (fs.existsSync(`${file}-journal`) && Date.now() < Math.min(tried + SAVING_MS, until)) sleep(50);
    let db = null, open = false, backup = null, done = false;
    try {
      db = new DatabaseSync(file, { timeout: 0 });
      // in WAL mode a commit then doesn't wait for the disk, which that mode allows without risk to the file: a shorter write
      if (db.prepare("PRAGMA journal_mode").get().journal_mode === "wal") db.exec("PRAGMA synchronous = NORMAL");
      const read = () => db.prepare("select Settings from ModelerSettings where Version = ?").get(version)?.Settings;
      const state = () => db.prepare("PRAGMA data_version").get().data_version;   // another one when somebody else wrote
      // all that can be is done before the lock is taken: it is held for the write alone
      do {
        db.exec("BEGIN"); const as = state(), was = read(); db.exec("COMMIT");
        if (was === undefined) throw new Error(`no settings row for Studio Pro ${version}`);
        const now = change(was); backup = backUp(file, path.join(dir, "settings-backups"));
        if (now === was) { done = true; return { backup, settings: was }; }
        const update = db.prepare("update ModelerSettings set Settings = ? where Version = ?");
        db.exec("BEGIN IMMEDIATE"); open = true;
        if (state() === as) {
          const n = update.run(now, version).changes; if (n !== 1) throw new Error(`the update touched ${n} rows; nothing written`);
          db.exec("PRAGMA busy_timeout = 2000"); db.exec("COMMIT"); open = false; done = true;
          return { backup, settings: now };
        }
        db.exec("ROLLBACK"); open = false;
        fs.rmSync(backup, { force: true }); backup = null;   // somebody wrote meanwhile: made again
      } while (Date.now() < until);
      throw new Error(`${file} was written again and again for ${WAIT_S} s, so nothing was changed. Close that Studio Pro, or wait, then run this again`);
    } catch (e) {
      if (!isBusy(e) && !isShut(e)) throw e;
      if (Date.now() >= until) throw new Error(isBusy(e)
        ? `${file} stayed busy for ${WAIT_S} s: another program is using it (a Studio Pro saving its settings, or another launch), so nothing was changed. Let it finish, or close that Studio Pro, then run this again (${e.message})`
        : `${file} couldn't be written for ${WAIT_S} s: another program has it to itself, or it is read-only. Nothing was changed (${e.message})`);
    } finally {
      if (open) try { db.exec("ROLLBACK"); } catch { /* closing undoes it too */ }
      try { db?.close(); } catch { /* the process ends */ }
      if (backup && !done) fs.rmSync(backup, { force: true });   // of a try that wrote nothing
    }
    sleep(Math.max(0, Math.min(TRY_MS, until - Date.now())));
  }
}
