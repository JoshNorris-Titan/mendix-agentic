// do save-app.ps1's Save and continue change the bytes on disk (a commit's checks were made on exactly these files)?
import { createHash } from "node:crypto"; import fs from "node:fs"; import path from "node:path";
export default async ({ s, say, flow, disk, save, wait }) => {
  const sum = () => Object.fromEntries(["Throwaway.mpr", "mprcontents/28/ae/28ae0753-4864-45d9-8b38-d5785c4255c9.mxunit"].map((f) => [path.basename(f), createHash("sha1").update(fs.readFileSync(path.join(s.dir, f))).digest("hex").slice(0, 10)]));
  await flow("$Number * 3"); await disk("$Number * 3", 10); await wait(5); say(JSON.stringify(sum())); save(); await wait(5); say(JSON.stringify(sum()));
};
