const {DatabaseSync}=require("node:sqlite");const fs=require("fs");
const db=new DatabaseSync(process.env.LOCALAPPDATA+"\\Mendix\\Settings.sqlite",{readOnly:true});
for(const r of db.prepare("select Version, Settings from ModelerSettings").all()){const j=JSON.parse(r.Settings).JdkLocations??{};
console.log(r.Version, JSON.stringify(j), Object.values(j).map(p=>fs.existsSync(p+"\\bin\\java.exe")?"installed":"MISSING").join(","))}
