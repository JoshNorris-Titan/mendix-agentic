import fs from "node:fs"; const [f,re,n=2500]=process.argv.slice(2);
for (const l of fs.readFileSync(f,"utf8").split("\n")) if (new RegExp(re).test(l)) { console.log(l.replace(/\\\\n|\\n/g,"\n").replace(/"\$(UnitID|BaseTypes)":("[^"]*"|\[[^\]]*\]),?/g,"").replace(/"\$ID":"([0-9a-f]{4})[^"]*",?/g,"").slice(0,+n)); console.log("======"); }
