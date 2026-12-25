export default async ({ s, w, ui, say, change, flow, git, disk, save, has, wait, F, G }) => {
  if (!/SUB_Number_Double/.test(ui("look"))) { ui("go:SUB_Number_Double"); s.close(); await s.open(); ui("look"); }
  say("--- D. the commit's question answered Save and continue"); await flow("$Number * 3"); await disk("$Number * 3", 10); ui("commitsave"); ui("asks"); await disk("$Number * 3", 0);
  say("--- E. an update over the connection of the same document"); await flow("$Number * 6"); await disk("$Number * 6", 10); await w.documentation("Microflows$Microflow", F, "spb301-E"); await disk("spb301-E", 10); await disk("$Number * 6", 0); ui("look"); ui("asks");
  say("--- F. closed, the question answered Discard"); await flow("$Number * 7"); await disk("$Number * 7", 10); ui("asks");
  const at = s.git("rev-parse", "HEAD"); say(s.close()); await disk("$Number * 7", 0, "after Discard: * 7"); await disk("$Number * 6", 0, "after Discard: * 6"); git();
  await s.open(); const x = await s.model.get((await s.model.list("Microflows$Microflow")).find((q) => q.$QualifiedName === F).$ID); say(`opened again, the model holds: ${x.objectCollection.objects.find((o) => o.$Type === "Microflows$EndEvent").returnValue}`);
};
