export default async ({ s, w, ui, say, change, flow, git, disk, save, has, wait, F, G }) => {
  const tabs = ui("look"); if (!/SUB_Number_Double/.test(tabs)) { say("its tab isn't open: opened, then the app opened again so that it is restored"); ui("go:SUB_Number_Double"); s.close(); await s.open(); ui("look"); }
  say("--- A. model service, tab restored at opening and never shown");
  await flow("$Number * 3"); await disk("$Number * 3", 10); ui("look"); ui("asks"); save(); ui("asks");
  say("--- B. its tab shown"); ui("tab:SUB_Number_Double"); ui(`shot:tab-shown-${s.version}`); ui("asks"); ui("key:^s"); ui("asks"); 
  say("--- C. model service, its tab in front"); await flow("$Number * 4"); await disk("$Number * 4", 10); ui("look"); ui("asks"); save(); ui("asks"); await disk("$Number * 4", 0); git();
};
