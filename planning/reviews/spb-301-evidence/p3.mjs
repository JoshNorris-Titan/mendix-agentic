export default async ({ s, w, ui, say, change, flow, git, disk, save, has, wait, F, G }) => {
  const f = "Microflows$Microflow";
  ui("look"); say("--- A. model service, tab restored at opening and never shown");
  await flow("$Number * 3"); await disk("$Number * 3", 10); ui("look"); ui("asks"); save(); ui("asks");
  ui("tab:SUB_Number_Double"); ui("menu:Save"); ui("asks"); await disk("$Number * 3", 0);
  say("--- B. model service, its tab in front"); await flow("$Number * 4"); await disk("$Number * 4", 10); ui("look"); ui("asks"); save(); ui("asks"); await disk("$Number * 4", 0);
  say("--- C. model service, shown once, another tab in front"); ui("tab:Order_Page"); await flow("$Number * 5"); await disk("$Number * 5", 10); ui("look"); ui("asks"); save(); ui("asks"); 
  say("--- D. then an update over the connection of the same document"); await flow("$Number * 6"); await disk("$Number * 6", 10); await w.documentation(f, F, "spb301-D"); await disk("spb301-D", 10); ui("look"); ui("asks"); git();
};
