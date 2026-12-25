export default async ({ s, w, ui, say, change, flow, git, disk, has, wait, F, G }) => {
  git(); ui("look");
  await flow("$Number * 3"); await disk("$Number * 3", 10, "model service, restored tab never shown"); git(); ui("look");
  await wait(20); await disk("$Number * 3", 0, "20 s later"); 
  ui("key:{F5}"); await wait(8); ui("look"); await disk("$Number * 3", 0, "after Run"); git();
};
