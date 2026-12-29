import * as h from "./h.mjs"; const {app,recorded,start,writes,JS,JV,newJs,java,outside,setAside,rewritten,fs,path}=h;
const show=async(n,a)=>{const r=await setAside(a);console.log("##",n,"\nfiles",r.files,"\nlines",r.lines.join("\n")||"(none)","\nstatus",a.changed());};
{ // 1 edit outside marks of an up-to-date file; start restores exactly the committed text
 const a=app();const js=newJs("Near","return 1;");a.put(JS("Near"),js);a.g("commit","-qam","current");
 a.put(JS("Near"),outside(js,"const LIMIT = 5;")); // ticket's edit
 recorded(a,()=>a.put(JS("Near"),js)); await show("edit erased by start -> equals commit",a); console.log(JSON.stringify(h.readRecord(a.record).rec.files)); }
{ // 2 renamed action; start removes the old file, writes the new
 const a=app();a.unit(h.JAVA,{$Type:"JavaActions$JavaAction",Name:"CheckAll",Documentation:""});
 recorded(a,()=>{fs.rmSync(path.join(a.dir,JV("Check")));a.put(JV("CheckAll"),java("CheckAll","return true;"));}); await show("renamed action, old removed by start",a);}
{ // 3 module renamed
 const a=app();a.unit(h.MODULE,{$Type:"Projects$ModuleImpl",Name:"Tools2"});
 recorded(a,()=>{fs.renameSync(path.join(a.dir,"javasource/tools"),path.join(a.dir,"javasource/tools2"));}); await show("renamed module",a);}
{ // 4 killed start made a new file
 const a=app();h.starting(a.checkout,a.record);writes(a);a.put(JS("Fresh"),newJs("Fresh","return 1;"));await show("killed start with a new file",a);}
{ // 5 no record, stale copies
 const a=app();start(a);await setAside(a);fs.rmSync(a.record);await show("record gone, old copies of an earlier try",a);}
{ // 6 case-only differences
 const a=app();a.g("mv",JS("Far"),JS("x"));a.g("mv",JS("x"),JS("far"));a.g("commit","-qm","case");fs.renameSync(path.join(a.dir,JS("far")),path.join(a.dir,JS("Far")));
 recorded(a,()=>a.put(JS("Far"),newJs("Far","return 1;")));await show("name differs in case from git's",a);}
{ // 7 deleted action
 const a=app();fs.rmSync(path.join(a.dir,`mprcontents/55/55/${h.JAVA}.mxunit`));recorded(a,()=>fs.rmSync(path.join(a.dir,JV("Check"))));await show("deleted action",a);}
{ // 8 staged new file by ticket (git add) unrecorded
 const a=app();a.put(JS("Brand"),newJs("Brand","return 1;"));recorded(a,()=>{});await show("ticket's own new action",a);}
{ // 9 ticket deletes a file before start, start writes it anew
 const a=app();fs.rmSync(path.join(a.dir,JS("Far")));recorded(a,()=>a.put(JS("Far"),newJs("Far","return 1;")));await show("deleted before the start, start writes again",a);}
{ // 10 ticket edits the user code, unterminated / indented marks variants with CR only? 
 const a=app();const odd=newJs("Near","return 1;").replace("// BEGIN USER CODE","//BEGIN USER CODE");a.put(JS("Near"),odd);a.g("commit","-qam","odd");
 recorded(a,()=>a.put(JS("Near"),newJs("Near","return 1;").replace("return 1;","return 2;")));await show("marks not recognised, code changed during start",a);}
